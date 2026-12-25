import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, ensureSchema } from "@/db";
import { tasks } from "@/db/schema";
import { getTaskDetail, recordFeedbackAndAdapt } from "@/db/repositories";
import { AppError, errorResponse } from "@/lib/errors";
import { getOrCreateSession, requireSession } from "@/lib/requestSession";
import { attachSessionCookie } from "@/lib/session";
import { nowIso } from "@/lib/utils";
import type { TaskCategory } from "@/domain/policyEngine";

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const { sessionId, isNew } = await getOrCreateSession(true);
    const detail = await getTaskDetail(sessionId, id);
    if (!detail) {
      throw new AppError("NOT_FOUND", "Task not found in this workspace.", 404);
    }
    const res = NextResponse.json(detail);
    return isNew ? attachSessionCookie(res, sessionId) : res;
  } catch (err) {
    return errorResponse(err);
  }
}

const PatchSchema = z.object({
  status: z.enum(["intake", "ready", "in_progress", "awaiting_external", "blocked_safety", "done"]).optional(),
  dueDate: z.string().nullable().optional(),
  snooze: z.boolean().optional(),
});

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const sessionId = await requireSession();
    const body = PatchSchema.parse(await req.json());
    await ensureSchema();
    const db = getDb();

    const existing = await db
      .select()
      .from(tasks)
      .where(and(eq(tasks.id, id), eq(tasks.sessionId, sessionId)))
      .limit(1);
    const task = existing[0];
    if (!task) {
      throw new AppError("NOT_FOUND", "Task not found.", 404);
    }

    const updates: Partial<typeof tasks.$inferInsert> = { updatedAt: nowIso() };
    if (body.status) updates.status = body.status;
    if (body.dueDate !== undefined) updates.dueDate = body.dueDate;
    if (body.snooze) {
      updates.snoozeCount = task.snoozeCount + 1;
      updates.dueDate = new Date(Date.now() + 86_400_000).toISOString();
    }

    await db.update(tasks).set(updates).where(eq(tasks.id, id));

    let adaptation = null;
    if (body.snooze) {
      adaptation = await recordFeedbackAndAdapt({
        sessionId,
        taskId: id,
        category: task.category as TaskCategory,
        signalType: "reminder_snoozed",
      });
    }

    const detail = await getTaskDetail(sessionId, id);
    return NextResponse.json({ ...detail, adaptation });
  } catch (err) {
    return errorResponse(err);
  }
}
