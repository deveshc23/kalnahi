import type { BatchItem } from "drizzle-orm/batch";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ensureSchema, getDb, writeTogether } from "@/db";
import { documents, drafts, memoryCards, taskLinks, taskSteps, tasks } from "@/db/schema";
import { LanguageCodeSchema } from "@/domain/languages";
import { getPolicyWeights, learnFrom, profilesOf } from "@/db/repositories";
import { sarvamFor } from "@/services/sarvam";
import { documentLine } from "@/services/sarvam/ownWords";
import type { DictateResult, SarvamAdapterSuite } from "@/services/sarvam/types";
import type { PolicyWeights, SupportedLanguage, TaskCategory } from "@/domain/policyEngine";
import { AppError, errorResponse } from "@/lib/errors";
import { writer } from "@/lib/events";
import { eventStream, wantsEvents } from "@/lib/eventStream";
import { planTexts, type IntakeEvent, type IntakeStageName } from "@/lib/intakeEvents";
import { enforceRateLimit } from "@/lib/rateLimit";
import { getOrCreateSession } from "@/lib/requestSession";
import { attachSessionCookie } from "@/lib/session";
import { DOCUMENT_TYPES, MAX_UPLOAD_BYTES } from "@/lib/upload";
import { newId, nowIso } from "@/lib/utils";
import { workspaceFor } from "@/lib/workspace";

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

/** A file as it came in, already checked. */
interface Upload {
  buffer: Buffer;
  fileName: string;
  mimeType: string;
}

interface Note {
  text: string;
  language: SupportedLanguage;
  audio: Upload | null;
  paper: Upload | null;
}

/** The note, or the reason why KalNahi can't take it. Nothing has been paid for yet. */
async function readNote(req: Request): Promise<Note> {
  let text = "";
  let language: SupportedLanguage = "hinglish";
  let docFile: File | null = null;
  let audioFile: File | null = null;

  const contentType = req.headers.get("content-type") ?? "";
  if (contentType.includes("multipart/form-data")) {
    const form = await req.formData();
    text = String(form.get("text") ?? "").slice(0, 4000).trim();
    language = LanguageSchema.parse(form.get("languageHint") ?? "hinglish");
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
    language = body.languageHint;
  }

  if (!text && !docFile && !audioFile) {
    throw new AppError("INVALID_INPUT", "Please type a task, record a voice note, or upload a bill/notice.", 400);
  }

  let audio: Upload | null = null;
  if (audioFile) {
    if (audioFile.size > MAX_UPLOAD_BYTES) {
      throw new AppError("FILE_TOO_LARGE", "This voice note is larger than 4 MB. Record a shorter one.", 413);
    }
    const mimeType = audioFile.type.split(";")[0]?.trim() || "audio/webm";
    if (!ALLOWED_AUDIO_MIMES.has(mimeType)) {
      throw new AppError("UNSUPPORTED_FILE", "Unsupported audio format. Please use WebM, WAV, MP3, or OGG.", 415);
    }
    audio = { buffer: Buffer.from(await audioFile.arrayBuffer()), fileName: sanitizeFileName(audioFile.name || "voice.webm"), mimeType };
  }

  let paper: Upload | null = null;
  if (docFile) {
    if (docFile.size > MAX_UPLOAD_BYTES) {
      throw new AppError("FILE_TOO_LARGE", "This file is larger than 4 MB. Add a photo of the page that matters instead.", 413);
    }
    if (!DOCUMENT_TYPES.includes(docFile.type)) {
      throw new AppError("UNSUPPORTED_FILE", "Only PDF, PNG, JPG, or WEBP files are accepted.", 415);
    }
    const buffer = Buffer.from(await docFile.arrayBuffer());
    if (!hasValidMagicBytes(buffer, docFile.type)) {
      throw new AppError("UNSUPPORTED_FILE", "File content does not match its declared format.", 415);
    }
    paper = { buffer, fileName: sanitizeFileName(docFile.name), mimeType: docFile.type };
  }

  return { text, language, audio, paper };
}

/** Dictate v2 leaves out the "uh" and "matlab". If it fails, Saaras writes down every word. */
async function listen(sarvam: SarvamAdapterSuite, audio: Upload, languageHint: SupportedLanguage): Promise<Omit<DictateResult, "degraded">> {
  try {
    return await sarvam.dictate.cleanTranscribe({ ...audio, languageHint });
  } catch (err) {
    if (err instanceof AppError && err.code === "SARVAM_CREDITS_EXHAUSTED") throw err;
    const { transcript, detectedLanguage } = await sarvam.speech.transcribe({ ...audio, languageHint });
    return { rawTranscript: transcript, cleanedText: transcript, detectedLanguage, corrections: [] };
  }
}

/** Works on a note and saves what comes of it. `tell` hears how far it is. */
async function workOn(
  { text, language: languageHint, audio, paper }: Note,
  { sessionId, sarvam, weights, tell }: { sessionId: string; sarvam: SarvamAdapterSuite; weights: PolicyWeights; tell: (event: IntakeEvent) => void }
) {
  const ts = nowIso();
  const show = writer(tell);
  let shown: Record<string, string> = {};
  const alsoShow = (texts: Record<string, string>) => show((shown = { ...shown, ...texts }));
  const during = async <T,>(stage: IntakeStageName, work: () => Promise<T>): Promise<T> => {
    tell({ type: "stage", stage, done: false });
    const result = await work();
    tell({ type: "stage", stage, done: true });
    return result;
  };

  // 1. Listen to the voice note and read the paper at the same time (in memory only: neither is kept).
  const hearing = audio ? during("listen", () => listen(sarvam, audio, languageHint)) : null;
  // What the paper says is explained in the language of the voice note, and that may still be on its way.
  const explainIn = hearing?.then((heard) => heard.detectedLanguage);
  explainIn?.catch(() => undefined);
  const [heard, parsedDoc] = await Promise.all([
    hearing?.then((heard) => {
      alsoShow({ heard: heard.cleanedText });
      return heard;
    }) ?? null,
    paper &&
      during("read", () =>
        sarvam.documentAi.parseAndExtract({
          ...paper,
          language: languageHint,
          explainIn,
          onProgress: ({ facts, summary }) => alsoShow({ ...Object.fromEntries(facts.map(([label, value]) => [`fact.${label}`, value])), paper: summary }),
        })
      ).then((doc) => {
        // Now the explanation takes the place of the single facts, and the plan has more room.
        shown = Object.fromEntries(Object.entries(shown).filter(([key]) => !key.startsWith("fact.")));
        alsoShow({ paper: doc.plainSummary });
        return doc;
      }),
  ]);
  const transcribedText = heard?.cleanedText ?? "";
  const language = heard?.detectedLanguage ?? languageHint;

  const combinedText = [text, transcribedText, parsedDoc ? documentLine(parsedDoc) : ""]
    .filter(Boolean)
    .join("\n")
    .trim();

  // 2. The stakes depend on the note and on the kind of task, so Prism weighs them as soon as 105B has named the kind.
  // Two tasks of one kind have the same stakes.
  const stakes = new Map<TaskCategory, ReturnType<typeof sarvam.prism.scoreTaskStakes>>();
  const stakesOf = (category: TaskCategory) => {
    let scores = stakes.get(category);
    if (!scores) {
      if (stakes.size === 0) tell({ type: "stage", stage: "weigh", done: false });
      scores = sarvam.prism.scoreTaskStakes({ text: combinedText, category, hasDocument: Boolean(parsedDoc) });
      // Whoever waits for it at the end hears of a failure.
      scores.catch(() => undefined);
      stakes.set(category, scores);
    }
    return scores;
  };

  // 3. One plan for all that is in the note.
  const before = shown;
  const decomposition = await during("plan", () =>
    sarvam.llm.decomposeTasks({
      text: combinedText,
      language,
      documentContext: parsedDoc,
      simplicityPref: weights.simplicityPref,
      onProgress: (plan) => {
        for (const { category } of plan.tasks) if (category) void stakesOf(category);
        show({ ...before, ...planTexts(plan) });
      },
    })
  );

  // 4. Everything that can fail comes before the first save, and the database takes all of it or nothing.
  const [scored, profiles] = await Promise.all([
    Promise.all(decomposition.tasks.map(async (item) => ({ item, prismScores: await stakesOf(item.category) }))),
    language === weights.preferredLanguage ? null : profilesOf(sessionId),
  ]);
  tell({ type: "stage", stage: "weigh", done: true });

  const db = getDb();
  const rows: BatchItem<"sqlite">[] = [];
  const tempToReal = new Map<string, string>();
  const createdTasks = [];

  for (const { item, prismScores } of scored) {
    const taskId = newId("tsk");
    tempToReal.set(item.tempKey, taskId);
    const effectiveStakes = Math.max(item.stakesScore, prismScores.stakesScore);

    rows.push(
      db.insert(tasks).values({
        id: taskId,
        sessionId,
        title: item.title,
        category: item.category,
        status: "ready",
        priorityScore: Math.max(item.priorityScore, Math.round(prismScores.urgencyScore * 100)),
        stakesScore: Number(effectiveStakes.toFixed(3)),
        originalInputText: combinedText.slice(0, 3500),
        inputLanguage: language,
        dueDate: item.dueDate,
        vendorName: item.vendorName,
        referenceId: item.referenceId,
        amountInr: item.amountInr,
        snoozeCount: 0,
        createdAt: ts,
        updatedAt: ts,
      })
    );

    if (item.steps.length > 0) {
      rows.push(
        db.insert(taskSteps).values(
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
        )
      );
    }

    if (item.draft) {
      rows.push(
        db.insert(drafts).values({
          id: newId("drf"),
          taskId,
          channel: item.draft.channel,
          language,
          tone: effectiveStakes >= 0.75 ? "firm" : "balanced",
          subject: item.draft.subject,
          body: item.draft.body,
          originalBody: item.draft.body,
          wasUserEdited: 0,
          createdAt: ts,
        })
      );
    }

    rows.push(
      db.insert(memoryCards).values({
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
        spokenLanguage: language,
        updatedAt: ts,
      })
    );

    createdTasks.push({ id: taskId, title: item.title, category: item.category, stakesScore: effectiveStakes });
  }

  // Store extracted document metadata ONLY (attached to primary task)
  const primaryTaskId = createdTasks[0]?.id;
  if (parsedDoc && paper && primaryTaskId) {
    rows.push(
      db.insert(documents).values({
        id: newId("doc"),
        taskId: primaryTaskId,
        sessionId,
        docType: parsedDoc.docType,
        fileNameSanitized: paper.fileName,
        mimeType: paper.mimeType,
        byteSize: paper.buffer.length,
        extractedJson: JSON.stringify(parsedDoc.extractedFields),
        plainSummary: parsedDoc.plainSummary,
        summaryLanguage: language,
        ocrConfidence: parsedDoc.ocrConfidence,
        redFlagsJson: JSON.stringify(parsedDoc.redFlags),
        createdAt: ts,
      })
    );
  }

  const createdLinks = [];
  for (const link of decomposition.links) {
    const sourceId = tempToReal.get(link.sourceTempKey);
    const targetId = tempToReal.get(link.targetTempKey);
    if (sourceId && targetId && sourceId !== targetId) {
      const linkId = newId("lnk");
      rows.push(
        db.insert(taskLinks).values({
          id: linkId,
          sessionId,
          sourceTaskId: sourceId,
          targetTaskId: targetId,
          relationType: link.relationType,
          sharedEntityJson: JSON.stringify(link.sharedEntity),
        })
      );
      createdLinks.push({ id: linkId, sourceTaskId: sourceId, targetTaskId: targetId });
    }
  }
  // The language of the note says something about the person, too.
  if (profiles) rows.push(...learnFrom(profiles, { sessionId, taskId: primaryTaskId, signalType: "language_switched", language }).saves);
  await writeTogether(rows);

  return {
    tasks: createdTasks,
    links: createdLinks,
    transcribedText: transcribedText || null,
    rawTranscript: heard?.rawTranscript || null,
    dictateCorrections: heard?.corrections ?? [],
    documentSummary: parsedDoc ? { plainSummary: parsedDoc.plainSummary, redFlags: parsedDoc.redFlags } : null,
    mockMode: sarvam.isMock,
  };
}

/**
 * A new note. A browser that asks for events hears what KalNahi is doing and reads the plan while it is being written.
 * Anybody else gets one answer at the end.
 */
export async function POST(req: Request) {
  try {
    const { sessionId, isNew } = await getOrCreateSession(false);
    enforceRateLimit(sessionId, "intake");
    await ensureSchema();
    const note = await readNote(req);
    const [sarvam, weights] = await Promise.all([sarvamFor("notes"), getPolicyWeights(sessionId, "global")]);
    const work = (tell: (event: IntakeEvent) => void) => workOn(note, { sessionId, sarvam, weights, tell });

    const res = wantsEvents(req)
      ? eventStream<IntakeEvent>(async (send) => {
          const result = await work(send);
          send({ type: "done", result, workspace: await workspaceFor(sessionId) });
        })
      : NextResponse.json(await work(() => undefined), { status: 201 });
    return isNew ? attachSessionCookie(res, sessionId) : res;
  } catch (err) {
    return errorResponse(err);
  }
}
