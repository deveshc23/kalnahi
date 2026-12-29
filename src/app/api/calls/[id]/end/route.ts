import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { ensureSchema, getDb, writeTogether } from "@/db";
import { callSessions, callTurns, memoryCards, taskSteps, tasks } from "@/db/schema";
import { learnFrom, profilesOf } from "@/db/repositories";
import { buildPracticeNote, otherSideName } from "@/domain/callScripts";
import { sarvamFor } from "@/services/sarvam";
import { fixedLine } from "@/services/sarvam/fixedLine";
import { siteState } from "@/lib/dailyLimit";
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

    const [[found], turns, state] = await Promise.all([
      db
        .select({ call: callSessions, task: tasks })
        .from(callSessions)
        .leftJoin(tasks, eq(tasks.id, callSessions.taskId))
        .where(and(eq(callSessions.id, callId), eq(callSessions.sessionId, sessionId)))
        .limit(1),
      db.select().from(callTurns).where(eq(callTurns.callSessionId, callId)).orderBy(asc(callTurns.turnIndex)),
      siteState(),
    ]);
    if (!found) throw new AppError("NOT_FOUND", "Call not found.", 404);
    const { call, task } = found;

    const sarvam = await sarvamFor("calls", { take: 0, state });
    const language = call.language as SupportedLanguage;
    // With nothing to sum up, 105B makes up a whole conversation.
    const answered = turns.some((t) => t.speaker === "rep");
    const [practiceNote, summary, [nextStep], profiles] = await Promise.all([
      fixedLine(sarvam.translate, language, (written) =>
        buildPracticeNote({ language: written, otherSide: otherSideName(task?.vendorName), answered })
      ),
      answered
        ? sarvam.llm.summarizeCallOutcome({
            taskTitle: task?.title ?? "Task call",
            language,
            history: turns.map((t) => ({ speaker: t.speaker, text: t.originalText, stopped: t.firewallStatus !== "SAFE" })),
          })
        : null,
      // The real call is still to be made: no step is ticked, and nobody owes an answer.
      db
        .select({ title: taskSteps.title })
        .from(taskSteps)
        .where(and(eq(taskSteps.taskId, call.taskId), eq(taskSteps.isCompleted, 0)))
        .orderBy(asc(taskSteps.stepOrder))
        .limit(1),
      profilesOf(sessionId),
    ]);
    // An AI or the person plays the other side, so a ticket number from this call isn't real.
    const outcomeSummary = summary ? `${practiceNote} ${summary.outcomeSummary}` : practiceNote;

    const ts = nowIso();
    const nextAction = !task ? "" : (nextStep?.title ?? "Nothing left to do here.");
    await writeTogether([
      db.update(callSessions).set({ status: "ended", outcomeSummary, endedAt: ts }).where(eq(callSessions.id, callId)),
      ...(task ? [db.update(tasks).set({ status: nextStep ? "in_progress" : "done", updatedAt: ts }).where(eq(tasks.id, task.id))] : []),
      ...(task && answered
        ? [
            // The spoken recap stays about the real task.
            db.update(memoryCards).set({ lastSummary: outcomeSummary, nextAction, updatedAt: ts }).where(eq(memoryCards.taskId, task.id)),
            ...learnFrom(profiles, { sessionId, taskId: task.id, category: task.category as TaskCategory, signalType: "call_resolved" }).saves,
          ]
        : []),
    ]);

    return NextResponse.json({ ok: true, outcomeSummary, nextAction });
  } catch (err) {
    return errorResponse(err);
  }
}
