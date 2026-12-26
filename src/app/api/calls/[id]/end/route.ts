import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { getDb, ensureSchema } from "@/db";
import { callSessions, callTurns, memoryCards, taskSteps, tasks } from "@/db/schema";
import { recordFeedbackAndAdapt } from "@/db/repositories";
import { buildPracticeNote, otherSideName } from "@/domain/callScripts";
import { getSarvamAdapters } from "@/services/sarvam";
import { fixedLine } from "@/services/sarvam/fixedLine";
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

    const sarvam = getSarvamAdapters();
    const language = call.language as SupportedLanguage;
    // With nothing to sum up, 105B makes up a whole conversation.
    const answered = turns.some((t) => t.speaker === "rep");
    const [practiceNote, summary] = await Promise.all([
      fixedLine(sarvam.translate, language, (written) =>
        buildPracticeNote({ language: written, otherSide: otherSideName(task?.vendorName), answered })
      ),
      answered
        ? sarvam.llm.summarizeCallOutcome({
            taskTitle: task?.title ?? "Task call",
            language,
            history: turns.map((t) => ({ speaker: t.speaker, text: t.originalText })),
          })
        : null,
    ]);
    // An AI or the person plays the other side, so a ticket number from this call isn't real.
    const outcomeSummary = summary ? `${practiceNote} ${summary.outcomeSummary}` : practiceNote;

    const ts = nowIso();
    let nextAction = "";
    await db
      .update(callSessions)
      .set({ status: "ended", outcomeSummary, endedAt: ts })
      .where(eq(callSessions.id, callId));

    if (task) {
      // The real call is still to be made: no step is ticked, and nobody owes an answer.
      const [nextStep] = await db
        .select({ title: taskSteps.title })
        .from(taskSteps)
        .where(and(eq(taskSteps.taskId, task.id), eq(taskSteps.isCompleted, 0)))
        .orderBy(asc(taskSteps.stepOrder))
        .limit(1);
      nextAction = nextStep?.title ?? "Nothing left to do here.";

      await db
        .update(tasks)
        .set({ status: nextStep ? "in_progress" : "done", updatedAt: ts })
        .where(eq(tasks.id, task.id));
      if (answered) {
        // The spoken recap stays about the real task.
        await db
          .update(memoryCards)
          .set({ lastSummary: outcomeSummary, nextAction, updatedAt: ts })
          .where(eq(memoryCards.taskId, task.id));

        await recordFeedbackAndAdapt({
          sessionId,
          taskId: task.id,
          category: task.category as TaskCategory,
          signalType: "call_resolved",
        });
      }
    }

    return NextResponse.json({ ok: true, outcomeSummary, nextAction });
  } catch (err) {
    return errorResponse(err);
  }
}
