import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, ensureSchema } from "@/db";
import { callSessions, callTurns, firewallEvents, tasks } from "@/db/schema";
import { recordFeedbackAndAdapt } from "@/db/repositories";
import { buildRefusal } from "@/domain/callScripts";
import type { FirewallRiskCategory } from "@/domain/firewall";
import { LanguageCodeSchema } from "@/domain/languages";
import { computeUiPolicy, type SupportedLanguage, type TaskCategory } from "@/domain/policyEngine";
import { getSarvamAdapters } from "@/services/sarvam";
import { fixedLineForBoth } from "@/services/sarvam/fixedLine";
import { AppError, errorResponse } from "@/lib/errors";
import { requireSession } from "@/lib/requestSession";
import { newId, nowIso } from "@/lib/utils";

const Schema = z.object({
  decision: z.enum(["BLOCK_AND_DEFLECT", "APPROVE_ONCE", "TAKE_OVER"]),
  /** What the other side speaks, so a refusal reaches them in their own language. */
  repLanguage: LanguageCodeSchema.optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string; eventId: string }> }
) {
  try {
    const { id: callId, eventId } = await context.params;
    const sessionId = await requireSession();
    const { decision, repLanguage: requestedRepLanguage } = Schema.parse(await req.json());
    await ensureSchema();
    const db = getDb();

    const evRows = await db
      .select()
      .from(firewallEvents)
      .where(
        and(
          eq(firewallEvents.id, eventId),
          eq(firewallEvents.callSessionId, callId),
          eq(firewallEvents.sessionId, sessionId)
        )
      )
      .limit(1);
    const ev = evRows[0];
    if (!ev) throw new AppError("NOT_FOUND", "Firewall event not found.", 404);

    const callRows = await db.select().from(callSessions).where(eq(callSessions.id, callId)).limit(1);
    const call = callRows[0];
    if (!call) throw new AppError("NOT_FOUND", "Call not found.", 404);

    const taskRows = await db.select().from(tasks).where(eq(tasks.id, call.taskId)).limit(1);
    const task = taskRows[0];
    const lang = call.language as SupportedLanguage;
    const repLanguage = requestedRepLanguage ?? lang;
    const ts = nowIso();

    await db.update(firewallEvents).set({ userDecision: decision }).where(eq(firewallEvents.id, eventId));
    await db.update(tasks).set({ status: "in_progress", updatedAt: ts }).where(eq(tasks.id, call.taskId));

    // Adapt safety strictness automatically from the user's real choice!
    const adaptation = await recordFeedbackAndAdapt({
      sessionId,
      taskId: call.taskId,
      category: (task?.category as TaskCategory) ?? "global",
      signalType: decision === "APPROVE_ONCE" ? "safety_override" : "safety_confirmed",
    });
    // The new limits, with this task's own stakes taken into account.
    const policy = computeUiPolicy(adaptation.after, task?.stakesScore ?? 0.5);

    const existingTurns = await db
      .select()
      .from(callTurns)
      .where(eq(callTurns.callSessionId, callId))
      .orderBy(asc(callTurns.turnIndex));

    let agentTurn = null;
    let audio = null;
    let translatedText: string | null = null;

    if (decision === "BLOCK_AND_DEFLECT") {
      const sarvam = getSarvamAdapters();
      const refusal = await fixedLineForBoth(sarvam.translate, { language: lang, repLanguage }, (spoken) =>
        buildRefusal({
          language: spoken,
          riskCategory: ev.riskCategory as FirewallRiskCategory,
          taskCategory: (task?.category as TaskCategory) ?? "general",
          amountInr: task?.amountInr ?? null,
        })
      );

      agentTurn = {
        id: newId("trn"),
        callSessionId: callId,
        turnIndex: existingTurns.length,
        speaker: "agent",
        originalText: refusal.shown,
        language: lang,
        audioDurationMs: null,
        firewallStatus: "SAFE",
        prismScoresJson: JSON.stringify({
          sensitiveDataRequest: 0.01,
          financialCommitment: 0.01,
          retentionStall: 0.01,
          coercionOrUrgency: 0.01,
          goalAlignment: 0.99,
          confidence: 0.98,
        }),
        createdAt: ts,
      };
      await db.insert(callTurns).values(agentTurn);

      const synth = await sarvam.speech.synthesize({
        text: refusal.spoken,
        language: repLanguage,
        pace: policy.voicePace,
      });
      audio = { ...synth, fallbackText: refusal.spoken };
      translatedText = refusal.translatedText;
    } else if (decision === "TAKE_OVER") {
      agentTurn = {
        id: newId("trn"),
        callSessionId: callId,
        turnIndex: existingTurns.length,
        speaker: "system",
        originalText: "You took over. KalNahi stays quiet until the rep speaks again.",
        language: lang,
        audioDurationMs: null,
        firewallStatus: "SAFE",
        prismScoresJson: "{}",
        createdAt: ts,
      };
      await db.insert(callTurns).values(agentTurn);
    }

    return NextResponse.json({
      ok: true,
      decision,
      agentTurn: agentTurn && { ...agentTurn, translatedText, repLanguage },
      audio,
      adaptation: { ...adaptation, uiPolicy: policy },
    });
  } catch (err) {
    return errorResponse(err);
  }
}
