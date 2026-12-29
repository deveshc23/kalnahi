import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, ensureSchema } from "@/db";
import { memoryCards, tasks } from "@/db/schema";
import { LanguageCodeSchema } from "@/domain/languages";
import { profilesOf, recordFeedbackAndAdapt, weightsFrom } from "@/db/repositories";
import { computeUiPolicy, type SupportedLanguage, type TaskCategory } from "@/domain/policyEngine";
import { getSarvamAdapters } from "@/services/sarvam";
import { AppError, errorResponse } from "@/lib/errors";
import { enforceRateLimit } from "@/lib/rateLimit";
import { requireSession } from "@/lib/requestSession";
import { voiceFor } from "@/lib/voice";

const Schema = z.object({
  text: z.string().max(2400).optional(),
  language: LanguageCodeSchema.optional(),
  isReplay: z.boolean().optional().default(false),
});

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const sessionId = await requireSession();
    enforceRateLimit(sessionId, "speak");
    const body = Schema.parse(await req.json().catch(() => ({})));
    await ensureSchema();
    const db = getDb();

    const [[task], [memory], profiles] = await Promise.all([
      db
        .select()
        .from(tasks)
        .where(and(eq(tasks.id, id), eq(tasks.sessionId, sessionId)))
        .limit(1),
      db.select().from(memoryCards).where(eq(memoryCards.taskId, id)).limit(1),
      profilesOf(sessionId),
    ]);
    if (!task) throw new AppError("NOT_FOUND", "Task not found.", 404);
    const uiPolicy = computeUiPolicy(weightsFrom(profiles, task.category as TaskCategory), task.stakesScore);

    const lang: SupportedLanguage = body.language ?? uiPolicy.preferredLanguage;
    const textToSpeak = body.text?.trim() || memory?.spokenScript || `${task.title}. ${memory?.nextAction ?? ""}`;

    const voice = await voiceFor(sessionId, { text: textToSpeak, language: lang, pace: uiPolicy.voicePace }, getSarvamAdapters());

    if (body.isReplay) {
      await recordFeedbackAndAdapt({
        sessionId,
        taskId: id,
        category: task.category as TaskCategory,
        signalType: "repeat_audio",
      });
    }

    return NextResponse.json(voice);
  } catch (err) {
    return errorResponse(err);
  }
}
