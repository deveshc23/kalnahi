import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, ensureSchema } from "@/db";
import { drafts, tasks } from "@/db/schema";
import { recordFeedbackAndAdapt } from "@/db/repositories";
import { AppError, errorResponse } from "@/lib/errors";
import { requireSession } from "@/lib/requestSession";
import type { TaskCategory } from "@/domain/policyEngine";

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const sessionId = await requireSession();
    const { body } = z.object({ body: z.string().min(1).max(6000) }).parse(await req.json());
    await ensureSchema();
    const db = getDb();

    const rows = await db
      .select({ draft: drafts, taskSessionId: tasks.sessionId, category: tasks.category })
      .from(drafts)
      .innerJoin(tasks, eq(drafts.taskId, tasks.id))
      .where(and(eq(drafts.id, id), eq(tasks.sessionId, sessionId)))
      .limit(1);

    const match = rows[0];
    if (!match) throw new AppError("NOT_FOUND", "Draft not found.", 404);

    await db.update(drafts).set({ body, wasUserEdited: 1 }).where(eq(drafts.id, id));

    const editedShorter = body.trim().length < match.draft.originalBody.trim().length * 0.85;
    const adaptation = await recordFeedbackAndAdapt({
      sessionId,
      taskId: match.draft.taskId,
      category: match.category as TaskCategory,
      signalType: "draft_edited",
      editedShorter,
    });

    return NextResponse.json({ ok: true, editedShorter, adaptation });
  } catch (err) {
    return errorResponse(err);
  }
}
