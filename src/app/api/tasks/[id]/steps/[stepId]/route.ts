import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, ensureSchema } from "@/db";
import { memoryCards, taskSteps, tasks } from "@/db/schema";
import { AppError, errorResponse } from "@/lib/errors";
import { requireSession } from "@/lib/requestSession";
import { nowIso } from "@/lib/utils";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string; stepId: string }> }
) {
  try {
    const { id, stepId } = await context.params;
    const sessionId = await requireSession();
    const { isCompleted } = z.object({ isCompleted: z.boolean() }).parse(await req.json());
    await ensureSchema();
    const db = getDb();

    const taskRows = await db
      .select()
      .from(tasks)
      .where(and(eq(tasks.id, id), eq(tasks.sessionId, sessionId)))
      .limit(1);
    if (!taskRows[0]) {
      throw new AppError("NOT_FOUND", "Task not found.", 404);
    }

    const ts = nowIso();
    await db
      .update(taskSteps)
      .set({ isCompleted: isCompleted ? 1 : 0, completedAt: isCompleted ? ts : null })
      .where(and(eq(taskSteps.id, stepId), eq(taskSteps.taskId, id)));

    const allSteps = await db
      .select()
      .from(taskSteps)
      .where(eq(taskSteps.taskId, id))
      .orderBy(asc(taskSteps.stepOrder));

    const doneCount = allSteps.filter((s) => s.isCompleted === 1).length;
    const nextStep = allSteps.find((s) => s.isCompleted === 0);
    const nextStatus = doneCount === allSteps.length && allSteps.length > 0 ? "done" : doneCount > 0 ? "in_progress" : "ready";

    await db.update(tasks).set({ status: nextStatus, updatedAt: ts }).where(eq(tasks.id, id));
    await db
      .update(memoryCards)
      .set({
        lastSummary: `${doneCount}/${allSteps.length} steps completed for ${taskRows[0].title}.`,
        nextAction: nextStep ? nextStep.title : "All steps done — mark outcome confirmed.",
        updatedAt: ts,
      })
      .where(eq(memoryCards.taskId, id));

    return NextResponse.json({ ok: true, status: nextStatus, steps: allSteps });
  } catch (err) {
    return errorResponse(err);
  }
}
