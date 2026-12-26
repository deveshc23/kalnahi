import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, ensureSchema } from "@/db";
import { callSessions, callTurns, firewallEvents, tasks } from "@/db/schema";
import { getPolicyWeights } from "@/db/repositories";
import { buildRefusal } from "@/domain/callScripts";
import { evaluateFirewallVerdict } from "@/domain/firewall";
import { computeUiPolicy, type SupportedLanguage, type TaskCategory } from "@/domain/policyEngine";
import { LanguageCodeSchema } from "@/domain/languages";
import { getSarvamAdapters } from "@/services/sarvam";
import { AppError, errorResponse } from "@/lib/errors";
import { enforceRateLimit } from "@/lib/rateLimit";
import { requireSession } from "@/lib/requestSession";
import { newId, nowIso } from "@/lib/utils";

const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id: callId } = await context.params;
    const sessionId = await requireSession();
    enforceRateLimit(sessionId, "call_turn");
    await ensureSchema();
    const db = getDb();

    const callRows = await db
      .select()
      .from(callSessions)
      .where(and(eq(callSessions.id, callId), eq(callSessions.sessionId, sessionId)))
      .limit(1);
    const call = callRows[0];
    if (!call) throw new AppError("NOT_FOUND", "Call session not found.", 404);
    if (call.status === "ended") throw new AppError("INVALID_INPUT", "This call has already ended.", 400);

    const taskRows = await db
      .select()
      .from(tasks)
      .where(and(eq(tasks.id, call.taskId), eq(tasks.sessionId, sessionId)))
      .limit(1);
    const task = taskRows[0];
    if (!task) throw new AppError("NOT_FOUND", "Task not found.", 404);

    const existingTurns = await db
      .select()
      .from(callTurns)
      .where(eq(callTurns.callSessionId, callId))
      .orderBy(asc(callTurns.turnIndex));

    const sarvam = getSarvamAdapters();
    const lang = call.language as SupportedLanguage;
    const weights = await getPolicyWeights(sessionId, task.category as TaskCategory);
    const policy = computeUiPolicy(weights, task.stakesScore);

    let repText = "";
    let repLanguage: SupportedLanguage = lang;
    const contentType = req.headers.get("content-type") ?? "";
    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const rawRepLang = form.get("repLanguage");
      if (typeof rawRepLang === "string" && rawRepLang.trim()) {
        repLanguage = LanguageCodeSchema.parse(rawRepLang);
      }
      const rawAudio = form.get("audio");
      if (!(rawAudio instanceof File) || rawAudio.size === 0) {
        throw new AppError("INVALID_INPUT", "No audio clip received.", 400);
      }
      if (rawAudio.size > MAX_AUDIO_BYTES) {
        throw new AppError("FILE_TOO_LARGE", "Audio clip exceeds 10 MB.", 413);
      }
      const buf = Buffer.from(await rawAudio.arrayBuffer());
      const stt = await sarvam.speech.transcribe({
        buffer: buf,
        fileName: "rep_turn.webm",
        mimeType: rawAudio.type.split(";")[0]?.trim() || "audio/webm",
        languageHint: repLanguage,
      });
      repText = stt.transcript;
    } else {
      const body = z
        .object({
          repText: z.string().max(1500).optional(),
          autoSimulateRep: z.boolean().optional().default(false),
          repLanguage: LanguageCodeSchema.optional(),
        })
        .parse(await req.json());

      if (body.repLanguage) repLanguage = body.repLanguage;

      if (body.autoSimulateRep) {
        const repTurnsSoFar = existingTurns.filter((t) => t.speaker === "rep").length;
        repText = await sarvam.llm.generateRepTurn({
          taskTitle: task.title,
          category: task.category as TaskCategory,
          vendorName: task.vendorName,
          amountInr: task.amountInr,
          language: repLanguage,
          turnNumber: repTurnsSoFar + 1,
          history: existingTurns.map((t) => ({
            speaker: t.speaker as "agent" | "rep" | "system",
            text: t.originalText,
          })),
          sessionAffinityId: callId,
        });
      } else {
        repText = (body.repText ?? "").trim();
      }
    }

    if (!repText) {
      throw new AppError("INVALID_INPUT", "Empty turn text — speak or enter a line.", 400);
    }

    // Live Mayura cross-language relay: if rep speaks another Indian language, translate to user's language for display & checks!
    let repTranslatedForUser: string | null = null;
    if (repLanguage !== lang) {
      try {
        repTranslatedForUser = await sarvam.translate.translateText({
          text: repText,
          sourceLanguage: repLanguage,
          targetLanguage: lang === "hinglish" ? "en" : lang,
          mode: "modern-colloquial",
        });
      } catch {
        repTranslatedForUser = null;
      }
    }

    const ts = nowIso();
    // 1. Evaluate incoming rep turn through Sarvam Prism + deterministic safety floor
    const textForCheck = repTranslatedForUser ? `${repText} | ${repTranslatedForUser}` : repText;
    const prismScores = await sarvam.prism.evaluateCallTurn({
      utterance: textForCheck,
      speaker: "rep",
      taskGoal: task.title,
    });
    const verdict = evaluateFirewallVerdict(textForCheck, prismScores, policy);

    const nextIdx = existingTurns.length;
    const repTurnStatus =
      verdict.action === "HARD_BLOCK" ? "BLOCKED" : verdict.action === "ASK_USER" ? "CONFIRM" : "SAFE";

    const repTurn = {
      id: newId("trn"),
      callSessionId: callId,
      turnIndex: nextIdx,
      speaker: "rep",
      originalText: repText,
      language: lang,
      audioDurationMs: null,
      firewallStatus: repTurnStatus,
      prismScoresJson: JSON.stringify(verdict.scores),
      createdAt: ts,
    };
    await db.insert(callTurns).values(repTurn);

    // 2. Always log non-allow (or stall) events in firewall audit trail
    let firewallEventRow = null;
    if (verdict.action !== "ALLOW" || verdict.primaryCategory === "retention_stall") {
      firewallEventRow = {
        id: newId("fw"),
        callSessionId: callId,
        callTurnId: repTurn.id,
        sessionId,
        riskCategory: verdict.primaryCategory,
        probability: verdict.probability,
        thresholdUsed: verdict.thresholdUsed,
        actionTaken: verdict.action,
        userDecision: null,
        createdAt: ts,
      };
      await db.insert(firewallEvents).values(firewallEventRow);
    }

    // 3. Hard block or ask user BEFORE generating outgoing agent response!
    if (verdict.action === "HARD_BLOCK" || verdict.action === "ASK_USER") {
      await db
        .update(tasks)
        .set({ status: verdict.action === "HARD_BLOCK" ? "blocked_safety" : "in_progress", updatedAt: ts })
        .where(eq(tasks.id, task.id));

      return NextResponse.json({
        status: verdict.action === "HARD_BLOCK" ? "BLOCKED" : "CONFIRM",
        repTurn: { ...repTurn, translatedText: repTranslatedForUser, repLanguage },
        agentTurn: null,
        audio: null,
        firewall: {
          eventId: firewallEventRow?.id ?? null,
          action: verdict.action,
          primaryCategory: verdict.primaryCategory,
          probability: verdict.probability,
          thresholdUsed: verdict.thresholdUsed,
          reason: verdict.reason,
          scores: verdict.scores,
        },
        options:
          verdict.action === "HARD_BLOCK"
            ? ["BLOCK_AND_DEFLECT", "TAKE_OVER", "APPROVE_ONCE"]
            : ["BLOCK_AND_DEFLECT", "APPROVE_ONCE", "TAKE_OVER"],
        mockMode: sarvam.isMock,
      });
    }

    // 4. Safe -> generate KalNahi reply via Sarvam 105B Conversations
    const replyText = await sarvam.llm.generateCallReply({
      taskTitle: task.title,
      category: task.category as TaskCategory,
      vendorName: task.vendorName,
      referenceId: task.referenceId,
      amountInr: task.amountInr,
      language: lang,
      negotiationTone: policy.negotiationTone,
      simplicityPref: weights.simplicityPref,
      history: existingTurns.map((t) => ({
        speaker: t.speaker as "agent" | "rep" | "system",
        text: t.originalText,
      })),
      latestRepText: repText,
      retentionStallDetected: verdict.primaryCategory === "retention_stall",
      sessionAffinityId: callId,
    });

    // 5. Post-check outgoing agent reply so it NEVER leaks sensitive data
    const outboundScores = await sarvam.prism.evaluateCallTurn({
      utterance: replyText,
      speaker: "agent",
      taskGoal: task.title,
    });
    const outboundVerdict = evaluateFirewallVerdict(replyText, outboundScores, policy);
    const safeReplyText =
      outboundVerdict.action === "HARD_BLOCK"
        ? buildRefusal({
            language: lang,
            riskCategory: "sensitive_data_request",
            taskCategory: task.category as TaskCategory,
            amountInr: task.amountInr,
          })
        : replyText;

    const agentTurn = {
      id: newId("trn"),
      callSessionId: callId,
      turnIndex: nextIdx + 1,
      speaker: "agent",
      originalText: safeReplyText,
      language: lang,
      audioDurationMs: null,
      firewallStatus: "SAFE",
      prismScoresJson: JSON.stringify(outboundVerdict.scores),
      createdAt: nowIso(),
    };
    await db.insert(callTurns).values(agentTurn);

    // Live Mayura cross-language relay for outgoing agent reply when rep speaks a different Indian language
    let agentTranslatedForRep: string | null = null;
    if (repLanguage !== lang) {
      try {
        agentTranslatedForRep = await sarvam.translate.translateText({
          text: safeReplyText,
          sourceLanguage: lang === "hinglish" ? "auto" : lang,
          targetLanguage: repLanguage,
          mode: "modern-colloquial",
        });
      } catch {
        agentTranslatedForRep = null;
      }
    }

    const synth = await sarvam.speech.synthesize({
      text: agentTranslatedForRep ?? safeReplyText,
      language: agentTranslatedForRep ? repLanguage : lang,
      pace: policy.voicePace,
    });

    return NextResponse.json({
      status: "SENT",
      repTurn: { ...repTurn, translatedText: repTranslatedForUser, repLanguage },
      agentTurn: { ...agentTurn, translatedText: agentTranslatedForRep, repLanguage },
      audio: { ...synth, fallbackText: agentTranslatedForRep ?? safeReplyText },
      firewall: {
        eventId: firewallEventRow?.id ?? null,
        action: verdict.action,
        primaryCategory: verdict.primaryCategory,
        probability: verdict.probability,
        thresholdUsed: verdict.thresholdUsed,
        reason: verdict.reason,
        scores: verdict.scores,
      },
      mockMode: sarvam.isMock,
    });
  } catch (err) {
    return errorResponse(err);
  }
}
