import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { getDb, ensureSchema } from "@/db";
import { callSessions, callTurns, memoryCards, tasks } from "@/db/schema";
import { recordFeedbackAndAdapt } from "@/db/repositories";
import { getSarvamAdapters } from "@/services/sarvam";
import { AppError, errorResponse } from "@/lib/errors";
import { requireSession } from "@/lib/requestSession";
import { nowIso } from "@/lib/utils";
import type { SupportedLanguage, TaskCategory } from "@/domain/policyEngine";

export async function POST(_req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id: callId } = await context.params;
    const sessionId = await requireSession();
    await ensureSchema();
    const db = getDb();

    const rows = await db
      .select()
      .from(callSessions)
      .where(and(eq(callSessions.id, callId), eq(callSessions.sessionId, sessionId)))
      .limit(1);
    const call = rows[0];
    if (!call) throw new AppError("NOT_FOUND", "Call not found.", 404);

    const taskRows = await db.select().from(tasks).where(eq(tasks.id, call.taskId)).limit(1);
    const task = taskRows[0];
    const turns = await db
      .select()
      .from(callTurns)
      .where(eq(callTurns.callSessionId, callId))
      .orderBy(asc(callTurns.turnIndex));

    const summary = await getSarvamAdapters().llm.summarizeCallOutcome({
      taskTitle: task?.title ?? "Task call",
      language: call.language as SupportedLanguage,
      history: turns.map((t) => ({ speaker: t.speaker, text: t.originalText })),
    });

    const ts = nowIso();
    await db
      .update(callSessions)
      .set({ status: "ended", outcomeSummary: summary.outcomeSummary, endedAt: ts })
      .where(eq(callSessions.id, callId));

    if (task) {
      await db.update(tasks).set({ status: "awaiting_external", updatedAt: ts }).where(eq(tasks.id, task.id));
      await db
        .update(memoryCards)
        .set({
          lastSummary: summary.outcomeSummary,
          nextAction: summary.nextAction,
          spokenScript: summary.outcomeSummary,
          updatedAt: ts,
        })
        .where(eq(memoryCards.taskId, task.id));

      await recordFeedbackAndAdapt({
        sessionId,
        taskId: task.id,
        category: task.category as TaskCategory,
        signalType: "call_resolved",
      });
    }

    return NextResponse.json({ ok: true, ...summary });
  } catch (err) {
    return errorResponse(err);
  }
}
