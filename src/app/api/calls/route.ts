import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, ensureSchema } from "@/db";
import { callSessions, callTurns, tasks } from "@/db/schema";
import { LanguageCodeSchema } from "@/domain/languages";
import { getPolicyWeights } from "@/db/repositories";
import { computeUiPolicy, type TaskCategory } from "@/domain/policyEngine";
import { getSarvamAdapters } from "@/services/sarvam";
import { AppError, errorResponse } from "@/lib/errors";
import { requireSession } from "@/lib/requestSession";
import { newId, nowIso } from "@/lib/utils";

const Schema = z.object({
  taskId: z.string().min(1),
  mode: z.enum(["ai_rep_sim", "human_mic"]).default("ai_rep_sim"),
  language: LanguageCodeSchema.optional(),
});

export async function POST(req: Request) {
  try {
    const sessionId = await requireSession();
    const body = Schema.parse(await req.json());
    await ensureSchema();
    const db = getDb();

    const rows = await db
      .select()
      .from(tasks)
      .where(and(eq(tasks.id, body.taskId), eq(tasks.sessionId, sessionId)))
      .limit(1);
    const task = rows[0];
    if (!task) throw new AppError("NOT_FOUND", "Task not found.", 404);

    const weights = await getPolicyWeights(sessionId, task.category as TaskCategory);
    const policy = computeUiPolicy(weights, task.stakesScore);
    const language = body.language ?? policy.preferredLanguage;
    const callId = newId("call");
    const ts = nowIso();

    await db.insert(callSessions).values({
      id: callId,
      taskId: task.id,
      sessionId,
      mode: body.mode,
      language,
      status: "active",
      outcomeSummary: null,
      startedAt: ts,
      endedAt: null,
    });

    const ref = task.referenceId ?? "my open request";
    const amt = task.amountInr ? `₹${task.amountInr.toLocaleString("en-IN")}` : "";
    const greeting =
      language === "hi"
        ? `नमस्ते, मैं ${task.vendorName ?? "सपोर्ट टीम"} से संदर्भ ${ref} ${amt ? `(${amt})` : ""} के बारे में बात कर रहा हूँ। कृपया ताज़ा स्थिति बताएं।`
        : language === "en"
          ? `Hello, I'm calling regarding reference ${ref} ${amt ? `for ${amt}` : ""} with ${task.vendorName ?? "your team"}. Could you please check the current status?`
          : `Namaste, main ${task.vendorName ?? "support team"} se ref ${ref} ${amt ? `(${amt})` : ""} ke regarding call kar raha hoon. Please status check kar sakte hain?`;

    const openingTurn = {
      id: newId("trn"),
      callSessionId: callId,
      turnIndex: 0,
      speaker: "agent",
      originalText: greeting,
      language,
      audioDurationMs: null,
      firewallStatus: "SAFE",
      prismScoresJson: JSON.stringify({
        sensitiveDataRequest: 0.01,
        financialCommitment: 0.03,
        retentionStall: 0.02,
        coercionOrUrgency: 0.01,
        goalAlignment: 0.96,
        confidence: 0.97,
      }),
      createdAt: ts,
    };
    await db.insert(callTurns).values(openingTurn);
    await db.update(tasks).set({ status: "in_progress", updatedAt: ts }).where(eq(tasks.id, task.id));

    const synth = await getSarvamAdapters().speech.synthesize({
      text: greeting,
      language,
      pace: policy.voicePace,
    });

    return NextResponse.json(
      {
        callId,
        status: "active",
        language,
        mode: body.mode,
        openingTurn,
        audio: { ...synth, fallbackText: greeting },
        uiPolicy: policy,
      },
      { status: 201 }
    );
  } catch (err) {
    return errorResponse(err);
  }
}
