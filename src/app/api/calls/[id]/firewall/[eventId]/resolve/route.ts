import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { z } from "zod";
import { ensureSchema, getDb, writeTogether } from "@/db";
import { callSessions, callTurns, firewallEvents, tasks } from "@/db/schema";
import { learnFrom, profilesOf } from "@/db/repositories";
import { buildRefusal } from "@/domain/callScripts";
import type { FirewallRiskCategory } from "@/domain/firewall";
import { LanguageCodeSchema } from "@/domain/languages";
import { computeUiPolicy, type SupportedLanguage, type TaskCategory } from "@/domain/policyEngine";
import { sarvamFor } from "@/services/sarvam";
import { fixedLineForBoth } from "@/services/sarvam/fixedLine";
import { siteState } from "@/lib/dailyLimit";
import { AppError, errorResponse } from "@/lib/errors";
import { requireSession } from "@/lib/requestSession";
import { newId, nowIso } from "@/lib/utils";
import { lineToSpeak } from "@/lib/voice";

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

    const [[ev], [found], existingTurns, profiles, state] = await Promise.all([
      db
        .select()
        .from(firewallEvents)
        .where(and(eq(firewallEvents.id, eventId), eq(firewallEvents.callSessionId, callId), eq(firewallEvents.sessionId, sessionId)))
        .limit(1),
      db
        .select({ call: callSessions, task: tasks })
        .from(callSessions)
        .leftJoin(tasks, eq(tasks.id, callSessions.taskId))
        .where(and(eq(callSessions.id, callId), eq(callSessions.sessionId, sessionId)))
        .limit(1),
      db.select({ id: callTurns.id }).from(callTurns).where(eq(callTurns.callSessionId, callId)),
      profilesOf(sessionId),
      siteState(),
    ]);
    if (!ev) throw new AppError("NOT_FOUND", "Firewall event not found.", 404);
    if (!found) throw new AppError("NOT_FOUND", "Call not found.", 404);
    const { call, task } = found;
    const lang = call.language as SupportedLanguage;
    const repLanguage = requestedRepLanguage ?? lang;
    const ts = nowIso();

    // Adapt safety strictness automatically from the user's real choice!
    const { saves, ...adaptation } = learnFrom(profiles, {
      sessionId,
      taskId: call.taskId,
      category: (task?.category as TaskCategory) ?? "global",
      signalType: decision === "APPROVE_ONCE" ? "safety_override" : "safety_confirmed",
    });
    // The new limits, with this task's own stakes taken into account.
    const policy = computeUiPolicy(adaptation.after, task?.stakesScore ?? 0.5);

    const rows: BatchItem<"sqlite">[] = [
      db.update(firewallEvents).set({ userDecision: decision }).where(eq(firewallEvents.id, eventId)),
      db.update(tasks).set({ status: "in_progress", updatedAt: ts }).where(eq(tasks.id, call.taskId)),
      ...saves,
    ];
    let agentTurn = null;
    let voice = null;
    let translatedText: string | null = null;

    if (decision === "BLOCK_AND_DEFLECT") {
      const sarvam = await sarvamFor("calls", { take: 0, state });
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
          deviceControl: 0.01,
          goalAlignment: 0.99,
          confidence: 0.98,
        }),
        createdAt: ts,
      };
      const spoken = lineToSpeak(sessionId, { text: refusal.spoken, language: repLanguage, pace: policy.voicePace }, sarvam);
      voice = spoken.line;
      rows.push(db.insert(callTurns).values(agentTurn), ...spoken.saves);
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
      rows.push(db.insert(callTurns).values(agentTurn));
    }
    await writeTogether(rows);

    return NextResponse.json({
      ok: true,
      decision,
      agentTurn: agentTurn && { ...agentTurn, translatedText, repLanguage },
      voice,
      adaptation: { ...adaptation, uiPolicy: policy },
    });
  } catch (err) {
    return errorResponse(err);
  }
}
