import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, ensureSchema } from "@/db";
import { drafts, tasks } from "@/db/schema";
import { LanguageCodeSchema } from "@/domain/languages";
import { getPolicyWeights, recordFeedbackAndAdapt } from "@/db/repositories";
import { getSarvamAdapters } from "@/services/sarvam";
import { AppError, errorResponse } from "@/lib/errors";
import { enforceRateLimit } from "@/lib/rateLimit";
import { requireSession } from "@/lib/requestSession";
import { newId, nowIso } from "@/lib/utils";
import type { TaskCategory } from "@/domain/policyEngine";

const Schema = z.object({
  channel: z.enum(["email", "whatsapp", "formal_letter"]).default("email"),
  language: LanguageCodeSchema.default("hinglish"),
  tone: z.enum(["collaborative", "balanced", "firm"]).optional(),
});

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const sessionId = await requireSession();
    enforceRateLimit(sessionId, "draft");
    const body = Schema.parse(await req.json());
    await ensureSchema();
    const db = getDb();

    const rows = await db
      .select()
      .from(tasks)
      .where(and(eq(tasks.id, id), eq(tasks.sessionId, sessionId)))
      .limit(1);
    const task = rows[0];
    if (!task) throw new AppError("NOT_FOUND", "Task not found.", 404);

    const weights = await getPolicyWeights(sessionId, task.category as TaskCategory);
    const chosenTone = body.tone ?? (weights.assertivenessPref >= 0.68 ? "firm" : weights.assertivenessPref <= 0.38 ? "collaborative" : "balanced");

    const [current] = await db.select({ body: drafts.body }).from(drafts).where(eq(drafts.taskId, id)).orderBy(desc(drafts.createdAt)).limit(1);

    const generated = await getSarvamAdapters().llm.generateDraft({
      taskTitle: task.title,
      category: task.category as TaskCategory,
      vendorName: task.vendorName,
      referenceId: task.referenceId,
      amountInr: task.amountInr,
      channel: body.channel,
      language: body.language,
      tone: chosenTone,
      simplicityPref: weights.simplicityPref,
      contextSummary: task.originalInputText,
      currentMessage: current?.body ?? null,
    });

    const draftRow = {
      id: newId("drf"),
      taskId: task.id,
      channel: body.channel,
      language: body.language,
      tone: chosenTone,
      subject: generated.subject,
      body: generated.body,
      originalBody: generated.body,
      wasUserEdited: 0,
      createdAt: nowIso(),
    };
    await db.insert(drafts).values(draftRow);

    if (body.language !== weights.preferredLanguage) {
      await recordFeedbackAndAdapt({
        sessionId,
        taskId: id,
        category: task.category as TaskCategory,
        signalType: "language_switched",
        language: body.language,
      });
    }

    return NextResponse.json({ draft: draftRow }, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}
