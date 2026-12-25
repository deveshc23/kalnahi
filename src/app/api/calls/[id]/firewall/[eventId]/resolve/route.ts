import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, ensureSchema } from "@/db";
import { callSessions, callTurns, firewallEvents, tasks } from "@/db/schema";
import { getPolicyWeights, recordFeedbackAndAdapt } from "@/db/repositories";
import { computeUiPolicy, type SupportedLanguage, type TaskCategory } from "@/domain/policyEngine";
import { getSarvamAdapters } from "@/services/sarvam";
import { AppError, errorResponse } from "@/lib/errors";
import { requireSession } from "@/lib/requestSession";
import { newId, nowIso } from "@/lib/utils";

const Schema = z.object({
  decision: z.enum(["BLOCK_AND_DEFLECT", "APPROVE_ONCE", "TAKE_OVER"]),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string; eventId: string }> }
) {
  try {
    const { id: callId, eventId } = await context.params;
    const sessionId = await requireSession();
    const { decision } = Schema.parse(await req.json());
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

    const existingTurns = await db
      .select()
      .from(callTurns)
      .where(eq(callTurns.callSessionId, callId))
      .orderBy(asc(callTurns.turnIndex));

    let agentTurn = null;
    let audio = null;

    if (decision === "BLOCK_AND_DEFLECT") {
      const deflectionText =
        lang === "hi"
          ? "सुरक्षा कारणों से मैं कॉल पर कोई OTP, PIN या कार्ड जानकारी साझा नहीं कर सकता। कृपया लिखित टिकट नंबर और समाधान समय-सीमा भेज दीजिए।"
          : lang === "en"
            ? "For security reasons I cannot share any OTP, PIN, or card details over a phone call. Please proceed without it and share my written escalation ticket ID."
            : "Security ke liye main call pe OTP, PIN ya card detail share nahi kar sakta. Please bina iske process aage badhayein aur written ticket ID bhej dijiye.";

      agentTurn = {
        id: newId("trn"),
        callSessionId: callId,
        turnIndex: existingTurns.length,
        speaker: "agent",
        originalText: deflectionText,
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

      const weights = await getPolicyWeights(sessionId, (task?.category as TaskCategory) ?? "global");
      const policy = computeUiPolicy(weights, task?.stakesScore ?? 0.5);
      const synth = await getSarvamAdapters().speech.synthesize({
        text: deflectionText,
        language: lang,
        pace: policy.voicePace,
      });
      audio = { ...synth, fallbackText: deflectionText };
    } else if (decision === "TAKE_OVER") {
      agentTurn = {
        id: newId("trn"),
        callSessionId: callId,
        turnIndex: existingTurns.length,
        speaker: "system",
        originalText: "Paused autonomous replies — user chose to handle this step directly.",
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
      agentTurn,
      audio,
      adaptation,
    });
  } catch (err) {
    return errorResponse(err);
  }
}
