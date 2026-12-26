import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb, ensureSchema } from "@/db";
import { documents, drafts, memoryCards, taskLinks, taskSteps, tasks } from "@/db/schema";
import { LanguageCodeSchema } from "@/domain/languages";
import { getPolicyWeights, recordFeedbackAndAdapt } from "@/db/repositories";
import { getSarvamAdapters } from "@/services/sarvam";
import type { ParsedDocumentResult } from "@/services/sarvam/types";
import type { SupportedLanguage } from "@/domain/policyEngine";
import { AppError, errorResponse } from "@/lib/errors";
import { enforceRateLimit } from "@/lib/rateLimit";
import { getOrCreateSession } from "@/lib/requestSession";
import { attachSessionCookie } from "@/lib/session";
import { DOCUMENT_TYPES, MAX_UPLOAD_BYTES } from "@/lib/upload";
import { newId, nowIso } from "@/lib/utils";

const ALLOWED_AUDIO_MIMES = new Set([
  "audio/webm",
  "audio/wav",
  "audio/x-wav",
  "audio/mpeg",
  "audio/mp4",
  "audio/ogg",
  "audio/mp3",
]);

const LanguageSchema = LanguageCodeSchema.default("hinglish");

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80) || "upload";
}

function hasValidMagicBytes(buf: Buffer, mime: string): boolean {
  if (buf.length < 4) return false;
  if (mime === "application/pdf") return buf.subarray(0, 4).toString("ascii") === "%PDF";
  if (mime === "image/png") return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  if (mime === "image/jpeg") return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (mime === "image/webp") return buf.subarray(0, 4).toString("ascii") === "RIFF";
  return true;
}

export async function POST(req: Request) {
  try {
    const { sessionId, isNew } = await getOrCreateSession(false);
    enforceRateLimit(sessionId, "intake");
    await ensureSchema();

    let text = "";
    let languageHint: SupportedLanguage = "hinglish";
    let docFile: File | null = null;
    let audioFile: File | null = null;

    const contentType = req.headers.get("content-type") ?? "";
    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      text = String(form.get("text") ?? "").slice(0, 4000).trim();
      languageHint = LanguageSchema.parse(form.get("languageHint") ?? "hinglish");
      const rawFile = form.get("file");
      const rawAudio = form.get("audio");
      if (rawFile instanceof File && rawFile.size > 0) docFile = rawFile;
      if (rawAudio instanceof File && rawAudio.size > 0) audioFile = rawAudio;
    } else {
      const body = z
        .object({
          text: z.string().max(4000).optional().default(""),
          languageHint: LanguageSchema.optional().default("hinglish"),
        })
        .parse(await req.json());
      text = body.text.trim();
      languageHint = body.languageHint;
    }

    if (!text && !docFile && !audioFile) {
      throw new AppError("INVALID_INPUT", "Please type a task, record a voice note, or upload a bill/notice.", 400);
    }

    const sarvam = getSarvamAdapters();
    const weights = await getPolicyWeights(sessionId, "global");
    const ts = nowIso();

    // 1. Optional voice rant intake via Dictate v2 (filler-stripped clean text!) with Saaras v4 fallback
    let transcribedText = "";
    let rawTranscript = "";
    let dictateCorrections: Array<{ heard: string; wrote: string; source: string }> = [];
    if (audioFile) {
      if (audioFile.size > MAX_UPLOAD_BYTES) {
        throw new AppError("FILE_TOO_LARGE", "This voice note is larger than 4 MB. Record a shorter one.", 413);
      }
      const mime = audioFile.type.split(";")[0]?.trim() || "audio/webm";
      if (!ALLOWED_AUDIO_MIMES.has(mime)) {
        throw new AppError("UNSUPPORTED_FILE", "Unsupported audio format. Please use WebM, WAV, MP3, or OGG.", 415);
      }
      const buf = Buffer.from(await audioFile.arrayBuffer());
      const safeAudioName = sanitizeFileName(audioFile.name || "voice.webm");
      try {
        const dictated = await sarvam.dictate.cleanTranscribe({
          buffer: buf,
          fileName: safeAudioName,
          mimeType: mime,
          languageHint,
        });
        rawTranscript = dictated.rawTranscript;
        transcribedText = dictated.cleanedText;
        dictateCorrections = dictated.corrections;
        languageHint = dictated.detectedLanguage;
      } catch (err) {
        if (err instanceof AppError && err.code === "SARVAM_CREDITS_EXHAUSTED") throw err;
        const stt = await sarvam.speech.transcribe({
          buffer: buf,
          fileName: safeAudioName,
          mimeType: mime,
          languageHint,
        });
        rawTranscript = stt.transcript;
        transcribedText = stt.transcript;
        languageHint = stt.detectedLanguage;
      }
    }

    // 2. Optional document parse via Document AI (in-memory only — zero raw binary persisted!)
    let parsedDoc: ParsedDocumentResult | null = null;
    if (docFile) {
      if (docFile.size > MAX_UPLOAD_BYTES) {
        throw new AppError("FILE_TOO_LARGE", "This file is larger than 4 MB. Add a photo of the page that matters instead.", 413);
      }
      if (!DOCUMENT_TYPES.includes(docFile.type)) {
        throw new AppError("UNSUPPORTED_FILE", "Only PDF, PNG, JPG, or WEBP files are accepted.", 415);
      }
      const buf = Buffer.from(await docFile.arrayBuffer());
      if (!hasValidMagicBytes(buf, docFile.type)) {
        throw new AppError("UNSUPPORTED_FILE", "File content does not match its declared format.", 415);
      }
      parsedDoc = await sarvam.documentAi.parseAndExtract({
        buffer: buf,
        fileName: sanitizeFileName(docFile.name),
        mimeType: docFile.type,
        language: languageHint,
      });
    }

    const combinedText = [text, transcribedText, parsedDoc ? `${parsedDoc.vendorName ?? ""} ${parsedDoc.plainSummary}` : ""]
      .filter(Boolean)
      .join("\n")
      .trim();

    // 3. Intersecting task decomposition via Sarvam 105B
    const decomposition = await sarvam.llm.decomposeTasks({
      text: combinedText,
      language: languageHint,
      documentContext: parsedDoc,
      simplicityPref: weights.simplicityPref,
    });

    // 4. Score stakes via Sarvam Prism. Everything that can fail comes before the first save, so a note is saved whole or not at all.
    const scored = await Promise.all(
      decomposition.tasks.map(async (item) => ({
        item,
        prismScores: await sarvam.prism.scoreTaskStakes({
          text: combinedText,
          category: item.category,
          hasDocument: Boolean(parsedDoc),
        }),
      }))
    );

    const db = getDb();
    const tempToReal = new Map<string, string>();
    const createdTasks = [];

    // 5. Persist normalized records
    for (const { item, prismScores } of scored) {
      const taskId = newId("tsk");
      tempToReal.set(item.tempKey, taskId);
      const effectiveStakes = Math.max(item.stakesScore, prismScores.stakesScore);

      await db.insert(tasks).values({
        id: taskId,
        sessionId,
        title: item.title,
        category: item.category,
        status: "ready",
        priorityScore: Math.max(item.priorityScore, Math.round(prismScores.urgencyScore * 100)),
        stakesScore: Number(effectiveStakes.toFixed(3)),
        originalInputText: combinedText.slice(0, 3500),
        inputLanguage: languageHint,
        dueDate: item.dueDate,
        vendorName: item.vendorName,
        referenceId: item.referenceId,
        amountInr: item.amountInr,
        snoozeCount: 0,
        createdAt: ts,
        updatedAt: ts,
      });

      if (item.steps.length > 0) {
        await db.insert(taskSteps).values(
          item.steps.map((s, idx) => ({
            id: newId("stp"),
            taskId,
            stepOrder: idx + 1,
            title: s.title,
            descriptionPlain: s.descriptionPlain,
            stepType: s.stepType,
            isCompleted: 0,
            completedAt: null,
          }))
        );
      }

      if (item.draft) {
        await db.insert(drafts).values({
          id: newId("drf"),
          taskId,
          channel: item.draft.channel,
          language: languageHint,
          tone: effectiveStakes >= 0.75 ? "firm" : "balanced",
          subject: item.draft.subject,
          body: item.draft.body,
          originalBody: item.draft.body,
          wasUserEdited: 0,
          createdAt: ts,
        });
      }

      await db.insert(memoryCards).values({
        id: newId("mem"),
        taskId,
        sessionId,
        lastSummary: item.memorySummary,
        nextAction: item.nextAction,
        keyFactsJson: JSON.stringify(
          [
            item.vendorName ? `Vendor: ${item.vendorName}` : null,
            item.referenceId ? `Ref: ${item.referenceId}` : null,
            item.amountInr ? `Amount: ₹${item.amountInr.toLocaleString("en-IN")}` : null,
          ].filter(Boolean)
        ),
        spokenScript: item.spokenScript,
        spokenLanguage: languageHint,
        updatedAt: ts,
      });

      createdTasks.push({ id: taskId, title: item.title, category: item.category, stakesScore: effectiveStakes });
    }

    // Store extracted document metadata ONLY (attached to primary task)
    const primaryTaskId = createdTasks[0]?.id;
    if (parsedDoc && docFile && primaryTaskId) {
      await db.insert(documents).values({
        id: newId("doc"),
        taskId: primaryTaskId,
        sessionId,
        docType: parsedDoc.docType,
        fileNameSanitized: sanitizeFileName(docFile.name),
        mimeType: docFile.type,
        byteSize: docFile.size,
        extractedJson: JSON.stringify(parsedDoc.extractedFields),
        plainSummary: parsedDoc.plainSummary,
        summaryLanguage: languageHint,
        ocrConfidence: parsedDoc.ocrConfidence,
        redFlagsJson: JSON.stringify(parsedDoc.redFlags),
        createdAt: ts,
      });
    }

    // Persist intersecting links
    const createdLinks = [];
    for (const link of decomposition.links) {
      const sourceId = tempToReal.get(link.sourceTempKey);
      const targetId = tempToReal.get(link.targetTempKey);
      if (sourceId && targetId && sourceId !== targetId) {
        const linkId = newId("lnk");
        await db.insert(taskLinks).values({
          id: linkId,
          sessionId,
          sourceTaskId: sourceId,
          targetTaskId: targetId,
          relationType: link.relationType,
          sharedEntityJson: JSON.stringify(link.sharedEntity),
        });
        createdLinks.push({ id: linkId, sourceTaskId: sourceId, targetTaskId: targetId });
      }
    }

    // Emit implicit language/voice adaptation signals
    if (languageHint !== weights.preferredLanguage) {
      await recordFeedbackAndAdapt({
        sessionId,
        taskId: primaryTaskId,
        signalType: "language_switched",
        language: languageHint,
      });
    }

    const res = NextResponse.json(
      {
        tasks: createdTasks,
        links: createdLinks,
        transcribedText: transcribedText || null,
        rawTranscript: rawTranscript || null,
        dictateCorrections,
        documentSummary: parsedDoc ? { plainSummary: parsedDoc.plainSummary, redFlags: parsedDoc.redFlags } : null,
        mockMode: sarvam.isMock,
      },
      { status: 201 }
    );
    return isNew ? attachSessionCookie(res, sessionId) : res;
  } catch (err) {
    return errorResponse(err);
  }
}
