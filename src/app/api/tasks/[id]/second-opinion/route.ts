import { NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { getDb, ensureSchema } from "@/db";
import { documents, tasks } from "@/db/schema";
import { getSarvamAdapters } from "@/services/sarvam";
import { AppError, errorResponse } from "@/lib/errors";
import { enforceRateLimit } from "@/lib/rateLimit";
import { requireSession } from "@/lib/requestSession";
import type { SupportedLanguage } from "@/domain/policyEngine";

/**
 * Independent 2nd-opinion verification powered by Sarvam Token Factory (Gemma 4 / GLM 5.3 Flash).
 * Cross-checks Sarvam 105B's bill summary and red flags for missed fees, waivers, or GST/TPA traps.
 */
export async function POST(_req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const sessionId = await requireSession();
    enforceRateLimit(sessionId, "second_opinion");
    await ensureSchema();
    const db = getDb();

    const rows = await db
      .select()
      .from(tasks)
      .where(and(eq(tasks.id, id), eq(tasks.sessionId, sessionId)))
      .limit(1);
    const task = rows[0];
    if (!task) throw new AppError("NOT_FOUND", "Task not found.", 404);

    const docRows = await db
      .select()
      .from(documents)
      .where(eq(documents.taskId, id))
      .orderBy(desc(documents.createdAt))
      .limit(1);
    const doc = docRows[0];

    let existingRedFlags: string[] = [];
    if (doc?.redFlagsJson) {
      try {
        existingRedFlags = JSON.parse(doc.redFlagsJson) as string[];
      } catch {
        existingRedFlags = [];
      }
    }

    const audit = await getSarvamAdapters().tokenFactory.secondOpinionAudit({
      taskTitle: task.title,
      vendorName: task.vendorName,
      amountInr: task.amountInr,
      existingSummary: doc?.plainSummary ?? task.originalInputText,
      existingRedFlags,
      language: task.inputLanguage as SupportedLanguage,
    });

    return NextResponse.json({ audit, mockMode: getSarvamAdapters().isMock });
  } catch (err) {
    return errorResponse(err);
  }
}
