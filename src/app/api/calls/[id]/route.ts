import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, ensureSchema } from "@/db";
import { tasks } from "@/db/schema";
import { getCallDetail, getPolicyWeights } from "@/db/repositories";
import { computeUiPolicy, type TaskCategory } from "@/domain/policyEngine";
import { AppError, errorResponse } from "@/lib/errors";
import { requireSession } from "@/lib/requestSession";

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const sessionId = await requireSession();
    const detail = await getCallDetail(sessionId, id);
    if (!detail) throw new AppError("NOT_FOUND", "Call session not found.", 404);

    await ensureSchema();
    const taskRows = await getDb()
      .select()
      .from(tasks)
      .where(and(eq(tasks.id, detail.call.taskId), eq(tasks.sessionId, sessionId)))
      .limit(1);
    const task = taskRows[0];
    const weights = await getPolicyWeights(sessionId, (task?.category as TaskCategory) ?? "global");
    const uiPolicy = computeUiPolicy(weights, task?.stakesScore ?? 0.5);

    return NextResponse.json({ ...detail, task, uiPolicy });
  } catch (err) {
    return errorResponse(err);
  }
}
