import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { getDb, ensureSchema } from "@/db";
import { callSessions, callTurns, memoryCards, taskSteps, tasks } from "@/db/schema";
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
    let nextAction = "";
    await db
      .update(callSessions)
      .set({ status: "ended", outcomeSummary: summary.outcomeSummary, endedAt: ts })
      .where(eq(callSessions.id, callId));

    if (task) {
      // The call step is done once the other side has actually spoken.
      const openSteps = await db
        .select({ id: taskSteps.id, stepType: taskSteps.stepType, title: taskSteps.title })
        .from(taskSteps)
        .where(and(eq(taskSteps.taskId, task.id), eq(taskSteps.isCompleted, 0)))
        .orderBy(asc(taskSteps.stepOrder));
      const callStep = turns.some((t) => t.speaker === "rep") ? openSteps.find((s) => s.stepType === "make_call") : undefined;
      if (callStep) {
        await db.update(taskSteps).set({ isCompleted: 1, completedAt: ts }).where(eq(taskSteps.id, callStep.id));
      }
      const nextStep = openSteps.find((s) => s !== callStep);
      nextAction = nextStep?.title ?? "Nothing left to do here.";

      await db
        .update(tasks)
        .set({ status: nextStep ? "awaiting_external" : "done", updatedAt: ts })
        .where(eq(tasks.id, task.id));
      await db
        .update(memoryCards)
        .set({
          lastSummary: summary.outcomeSummary,
          nextAction,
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

    return NextResponse.json({ ok: true, ...summary, nextAction });
  } catch (err) {
    return errorResponse(err);
  }
}
