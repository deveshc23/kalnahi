import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, ensureSchema } from "@/db";
import { tasks } from "@/db/schema";
import { LanguageCodeSchema } from "@/domain/languages";
import { recordFeedbackAndAdapt } from "@/db/repositories";
import { errorResponse } from "@/lib/errors";
import { requireSession } from "@/lib/requestSession";
import type { TaskCategory } from "@/domain/policyEngine";

const Schema = z.object({
  taskId: z.string().optional(),
  signalType: z.enum([
    "thumbs_up",
    "thumbs_down",
    "simpler_requested",
    "repeat_audio",
    "language_switched",
  ]),
  language: LanguageCodeSchema.optional(),
});

export async function POST(req: Request) {
  try {
    const sessionId = await requireSession();
    const body = Schema.parse(await req.json());
    await ensureSchema();

    let category: TaskCategory | "global" = "global";
    if (body.taskId) {
      const rows = await getDb()
        .select({ category: tasks.category })
        .from(tasks)
        .where(and(eq(tasks.id, body.taskId), eq(tasks.sessionId, sessionId)))
        .limit(1);
      if (rows[0]) category = rows[0].category as TaskCategory;
    }

    const result = await recordFeedbackAndAdapt({
      sessionId,
      taskId: body.taskId ?? null,
      category,
      signalType: body.signalType,
      language: body.language,
    });

    return NextResponse.json(result);
  } catch (err) {
    return errorResponse(err);
  }
}
