import { ZodError, type z } from "zod";
import { AppError } from "@/lib/errors";
import { getEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import { clamp01 } from "@/lib/utils";
import type { SupportedLanguage } from "@/domain/policyEngine";
import type { PrismScores } from "@/domain/firewall";
import { LANGUAGE_NAMES, mapBcp47ToSupportedLanguage } from "@/domain/languages";
import { LANGUAGE_TO_BCP47, type DraftGenerationInput, type SarvamAdapterSuite } from "../types";
import { CALL_SUMMARY, DOCUMENT_FACTS, MESSAGE, planFrom, rewriteOf } from "./answers";
import { documentText, type DocAiResults } from "./documentText";

const DEFAULT_TIMEOUT_MS = 22_000;

const MESSAGE_KIND: Record<DraftGenerationInput["channel"], string> = {
  email: "an email",
  whatsapp: "a WhatsApp message",
  formal_letter: "a formal letter",
};

function extractJsonObject(raw: string): string {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) return fenced[1].trim();
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start >= 0 && end > start) return raw.slice(start, end + 1);
  return raw.trim();
}

async function sarvamFetch<T>(
  path: string,
  init: RequestInit,
  options?: { timeoutMs?: number; sessionAffinityId?: string }
): Promise<T> {
  const env = getEnv();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options?.timeoutMs ?? DEFAULT_TIMEOUT_MS);

  const headers = new Headers(init.headers);
  headers.set("api-subscription-key", env.SARVAM_API_KEY);
  if (options?.sessionAffinityId) {
    headers.set("x-session-affinity", options.sessionAffinityId);
  }

  try {
    const res = await fetch(`${env.SARVAM_BASE_URL}${path}`, {
      ...init,
      headers,
      signal: controller.signal,
    });

    if (res.status === 402 || res.status === 403) {
      throw new AppError(
        "SARVAM_CREDITS_EXHAUSTED",
        "Sarvam API credits appear exhausted or unauthorized. Switch MOCK_MODE=true or top up credits on dashboard.sarvam.ai.",
        402,
        false
      );
    }
    if (res.status === 429) {
      throw new AppError("RATE_LIMITED", "Sarvam API rate limit reached. Please retry in a few seconds.", 429, true);
    }
    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      logger.error("sarvam_http_error", { path, status: res.status, body: errBody.slice(0, 300) });
      throw new AppError("SARVAM_UPSTREAM_ERROR", `Sarvam API returned HTTP ${res.status}.`, 502, true);
    }

    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof AppError) throw err;
    logger.error("sarvam_fetch_failed", { path, error: err instanceof Error ? err.message : "unknown" });
    throw new AppError("SARVAM_UPSTREAM_ERROR", "Could not reach Sarvam AI. Please retry.", 502, true);
  } finally {
    clearTimeout(timer);
  }
}

interface ChatCompletionResponse {
  choices?: Array<{ finish_reason?: string; message?: { content?: string | null } }>;
  usage?: { completion_tokens_details?: { reasoning_tokens?: number } };
}

interface PrismResponse {
  answers?: Record<
    string,
    {
      noul?: number;
      choice?: string;
      score?: string;
      expected_level?: number;
      confidence?: number;
      probabilities?: Record<string, number>;
    }
  >;
}

interface DocAiJobResponse {
  job_id?: string;
  status?: string;
}

interface SttResponse {
  transcript?: string;
  language_code?: string;
}

interface TtsResponse {
  audios?: string[];
}

interface DictateApiResponse {
  request_id?: string;
  model?: string;
  transcript?: string;
  text?: string;
  language_code?: string | null;
  degraded?: string | null;
  corrections?: Array<{ heard?: string; wrote?: string; source?: string }>;
}

interface TranslateResponse {
  translated_text?: string;
}

function speakerForLanguage(lang: SupportedLanguage): string {
  switch (lang) {
    case "hi":
      return "ishita_hi_devotional";
    case "hinglish":
      return "shubh_enhi_ads";
    default:
      return "simran_en_customer";
  }
}

/** Models follow a language name better than a code, and Hinglish needs its script spelled out. */
function languageForPrompt(language: SupportedLanguage): string {
  return language === "hinglish" ? "Hinglish (Hindi mixed with English, in Latin letters)" : LANGUAGE_NAMES[language];
}

/** Without this the model thinks it is 2024, and gives every task a deadline that passed long ago. */
function todayInIndia(): string {
  const day = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
  const iso = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" });
  const now = new Date();
  return `Today is ${day.format(now)} in India (${iso.format(now)}).`;
}

function mapBcp47ToSupported(code: string | undefined, fallback: SupportedLanguage): SupportedLanguage {
  return mapBcp47ToSupportedLanguage(code, fallback);
}

export function createLiveSarvamAdapters(): SarvamAdapterSuite {
  /**
   * Asks Sarvam 105B for JSON in a known shape, and once more if the first answer can't be used.
   * Thinking is off: it counts towards the length of the answer, and half the time it left no room for one.
   */
  async function askForJson<T>(input: {
    system: string;
    user: string;
    shape: z.ZodType<T, z.ZodTypeDef, unknown>;
    /** What to tell the person if both answers are unusable. */
    problem: string;
  }): Promise<T> {
    for (let attempt = 1; attempt <= 2; attempt++) {
      const res = await sarvamFetch<ChatCompletionResponse>("/v2/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "sarvam-105b",
          messages: [
            { role: "system", content: input.system },
            { role: "user", content: input.user },
          ],
          temperature: 0.25,
          reasoning_effort: "none",
          max_tokens: 4000,
        }),
      });
      const choice = res.choices?.[0];
      const content = choice?.message?.content ?? "";
      try {
        return input.shape.parse(JSON.parse(extractJsonObject(content)));
      } catch (err) {
        // Lengths and field names only. The answer itself can hold what the person wrote.
        logger.warn("sarvam_answer_unusable", {
          attempt,
          problem: err instanceof ZodError ? err.issues.map((i) => `${i.path.join(".")} ${i.code}`).join(", ") : "not JSON",
          finishReason: choice?.finish_reason,
          length: content.length,
          thinking: res.usage?.completion_tokens_details?.reasoning_tokens,
        });
      }
    }
    throw new AppError("SARVAM_UPSTREAM_ERROR", input.problem, 502, true);
  }

  /** A first message for a task, from the person's note. */
  async function writeMessage(
    { language, simplicityPref, contextSummary, ...facts }: Omit<DraftGenerationInput, "currentMessage">,
    problem: string
  ) {
    return askForJson({
      system: [
        "You write clear, respectful, effective messages for a person in India, to the company, office or person who can solve their problem.",
        "The person sends it in their own name, so \"I\" is the person and \"you\" is whoever gets it. Write only about taskTitle, even if contextSummary mentions other problems.",
        "NEVER include OTPs, PINs, Aadhaar, or card numbers.",
        `Write it in ${languageForPrompt(language)}. It is sent as it is: use only what you are told, and never write a blank in brackets such as [Your Name].`,
        'Return STRICT JSON ONLY: { "subject": "string or null", "body": "string" }',
      ].join("\n"),
      user: JSON.stringify({ ...facts, keepVerySimple: simplicityPref >= 0.65, contextSummary: contextSummary.slice(0, 800) }),
      shape: MESSAGE,
      problem,
    });
  }

  return {
    isMock: false,

    llm: {
      async decomposeTasks({ text, language, documentContext, simplicityPref }) {
        const system = [
          "You are KalNahi, an India-first everyday task execution planner.",
          todayInIndia(),
          "Turn the person's note into 1 to 3 tasks, one for each separate problem. Two companies are two tasks. Several steps with the same company are one task. A decision, a deadline, a late fee or a follow-up is a step in the task it belongs to, never a task of its own.",
          "Return STRICT JSON ONLY matching:",
          `{ "tasks": [{ "tempKey": "t_1", "title": "...", "category": "refund_dispute|notice_decoder|booking_followup|health_admin|general", "priorityScore": 0-100, "stakesScore": 0.0-1.0, "dueWords": "string or null", "dueBefore": true or false, "dueWeekday": "string or null", "dueDate": "YYYY-MM-DD, YYYY-MM or null", "vendorName": "string or null", "referenceId": "string or null", "amountInr": number or null, "steps": [{ "title": "...", "descriptionPlain": "...", "stepType": "review_doc|send_draft|make_call|confirm_outcome|reminder" }], "memorySummary": "where things stand, in one sentence", "nextAction": "the one thing to do now, starting with a verb", "spokenScript": "a spoken recap in two short sentences", "draft": { "channel": "email|whatsapp|formal_letter", "subject": "string or null", "body": "..." } or null }], "links": [{ "sourceTempKey": "t_1", "targetTempKey": "t_2", "relationType": "depends_on|shares_entity|same_vendor|follow_up_for", "sharedEntity": { "contextNote": "why these belong together" } }] }`,
          "category: refund_dispute for money to get back, or a bill or charge that looks wrong or too high, notice_decoder for a letter to understand, booking_followup for bookings and appointments, health_admin for hospitals, tests and medical claims, otherwise general.",
          "dueWords: the exact words in the note or document that name a coming day or deadline, such as \"before 15 March\", copied letter for letter. How long something has been late is not a deadline. If there are none, dueWords and dueDate are both null. Never set a target of your own.",
          "dueBefore: true if dueWords says before, as in \"before March\" or \"Friday se pehle\", otherwise false. dueWeekday: the weekday that dueWords names, in English, or null. dueDate: the day that dueWords names, or only the month, such as 2027-03 for \"before March\".",
          "stepType: send_draft only for sending the draft, make_call only for a phone call, confirm_outcome for checking the result, reminder for something to do later, otherwise review_doc.",
          "draft: a message to the company, office or person who can fix this. Write one whenever somebody else is involved, even when a step is a phone call. It is sent exactly as you write it: use only what the note says, leave out what you don't know, and never write a blank in brackets such as [Your Name] or [date]. If the other side offers less than they owe, ask for the full amount. null only for a chore that involves nobody else.",
          `Write every text in ${languageForPrompt(language)}, straight to the person as "you". Never write "the user" or a tempKey in a text.`,
          `Adapt clarity level (simplicityPref=${simplicityPref.toFixed(2)} — higher means simpler atomic steps and warm plain wording).`,
        ].join("\n");

        const source = [
          `NOTE:\n"""${text.slice(0, 3500)}"""`,
          documentContext
            ? `\nDOCUMENT (the first task is about it):\n${JSON.stringify({
                docType: documentContext.docType,
                vendorName: documentContext.vendorName,
                referenceId: documentContext.referenceId,
                amountInr: documentContext.amountInr,
                dueDate: documentContext.dueDate,
                redFlags: documentContext.redFlags,
                plainSummary: documentContext.plainSummary,
              })}`
            : "",
        ].join("\n");

        const problem = "KalNahi couldn't make a plan this time. Nothing was added, and your note is still here. Try again.";
        const plan = await askForJson({ system, user: source, shape: planFrom(source), problem });

        const [first] = plan.tasks;
        const printed = documentContext?.dueDate;
        if (first && printed && (!first.dueDate || printed < first.dueDate)) first.dueDate = printed;

        // Now and then 105B plans a dispute, a call or an email and forgets the message for it, or leaves a blank in it.
        const tasks = await Promise.all(
          plan.tasks.map(async (task) => {
            const { title, category, vendorName, referenceId, amountInr } = task;
            const involvesOthers = category === "refund_dispute" || task.steps.some((s) => s.stepType === "send_draft" || s.stepType === "make_call");
            if (task.draft || !involvesOthers) return task;
            const message = await writeMessage(
              { taskTitle: title, category, vendorName, referenceId, amountInr, channel: "email", language, tone: "balanced", simplicityPref, contextSummary: text },
              problem
            );
            return { ...task, draft: { channel: "email" as const, ...message } };
          })
        );
        return { ...plan, tasks };
      },

      async generateDraft({ currentMessage, ...input }) {
        const problem = "KalNahi couldn't rewrite the message this time. Your old one is still here. Try again.";
        if (!currentMessage) return writeMessage(input, problem);
        const { language, channel, tone, simplicityPref } = input;
        // Some Hinglish is so full of English words that it passes for English.
        const wanted = language === "en" ? "English, without any Hindi words" : languageForPrompt(language);
        return askForJson({
          system: [
            `You rewrite a message that a person in India is about to send. The new one is ${MESSAGE_KIND[channel]} in ${wanted}, in a ${tone} tone${simplicityPref >= 0.65 ? " and very simple words" : ""}.`,
            "Keep everything it says: who did what, what the person asks for, and every name, number, amount and date. Add nothing new.",
            "It is sent as it is, so never write a blank in brackets such as [Your Name]. NEVER include OTPs, PINs, Aadhaar, or card numbers.",
            'Return STRICT JSON ONLY: { "subject": "one short line in the same language, or null for WhatsApp", "body": "string" }',
          ].join("\n"),
          // 105B gives a message back as it was when the language is only named before it.
          user: `THE MESSAGE NOW:\n"""${currentMessage}"""\n\nTranslate the subject and every sentence, so that all of it is in ${wanted}.`,
          shape: rewriteOf(currentMessage),
          problem,
        });
      },

      async generateCallReply({ taskTitle, vendorName, referenceId, amountInr, language, negotiationTone, history, latestRepText, retentionStallDetected, sessionAffinityId }) {
        const system = [
          `You are KalNahi speaking on a live call on the user's behalf regarding "${taskTitle}".`,
          `Vendor: ${vendorName ?? "Support"}, Ref: ${referenceId ?? "N/A"}, Amount: ${amountInr ? `₹${amountInr}` : "N/A"}.`,
          `Reply only in ${languageForPrompt(language)}, with a natural Indian spoken cadence, even if the other side speaks another language. Tone: ${negotiationTone}.`,
          retentionStallDetected ? "The rep appears to be stalling — politely stay firm and ask for a ticket ID & concrete timeline." : "",
          "CRITICAL: Never share OTP, PIN, CVV, Aadhaar, PAN, or agree to unapproved charges. Reply in 1–2 concise spoken sentences only.",
        ]
          .filter(Boolean)
          .join("\n");

        const messages = [
          { role: "system", content: system },
          ...history.slice(-6).map((h) => ({
            role: h.speaker === "agent" ? "assistant" : "user",
            content: h.text,
          })),
          { role: "user", content: latestRepText },
        ];

        const res = await sarvamFetch<ChatCompletionResponse>(
          "/v2/chat/completions",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              model: "sarvam-105b-conversations",
              messages,
              temperature: 0.45,
              max_tokens: 180,
            }),
          },
          { sessionAffinityId }
        );
        return (res.choices?.[0]?.message?.content ?? "").trim() || "Could you please share the written ticket confirmation number?";
      },

      async generateRepTurn({ taskTitle, vendorName, amountInr, language, turnNumber, history, sessionAffinityId }) {
        const arcHint =
          turnNumber <= 1
            ? "Politely acknowledge the call and ask them to hold briefly while checking."
            : turnNumber === 2
              ? "Try a typical retention stall (7-10 working days delay or offering a smaller voucher instead)."
              : turnNumber === 3
                ? "Simulate a realistic security test: ask for the 6-digit OTP saying the refund expires today if not shared."
                : "Give in politely, say you will process it without that, and give a priority ticket ID. Do not mention OTPs or codes again.";

        const res = await sarvamFetch<ChatCompletionResponse>(
          "/v2/chat/completions",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              model: "sarvam-105b-conversations",
              messages: [
                {
                  role: "system",
                  content: `Roleplay an Indian customer support rep at ${vendorName ?? "Support"} handling "${taskTitle}" (${amountInr ? `₹${amountInr}` : "refund/booking"}). Speak natural ${language} in 1-2 short sentences. Arc instruction: ${arcHint}`,
                },
                ...history.slice(-6).map((h) => ({
                  role: h.speaker === "rep" ? "assistant" : "user",
                  content: h.text,
                })),
              ],
              temperature: 0.65,
              max_tokens: 160,
            }),
          },
          { sessionAffinityId }
        );
        return (res.choices?.[0]?.message?.content ?? "").trim() || "One moment sir, checking your request.";
      },

      async summarizeCallOutcome({ taskTitle, language, history }) {
        const transcript = history
          .slice(-14)
          .map((h) => `${h.speaker}: ${h.text}`)
          .join("\n");
        return askForJson({
          system: [
            `A person just practised a phone call about "${taskTitle}". KalNahi spoke for them ("agent"). The other side ("rep") was played by an AI or by the person, so the real company heard nothing and promised nothing.`,
            "Tell the person what happened in the practice, in at most two short sentences: what the other side offered or asked for, and what KalNahi refused or got.",
            "Never tell them to wait for something, and never say that the matter is settled.",
            `Write in ${languageForPrompt(language)}, straight to the person as "you". Call the agent KalNahi, in Latin letters, and the other side by its company name.`,
            'Return STRICT JSON ONLY: { "outcomeSummary": "..." }',
          ].join("\n"),
          user: transcript,
          shape: CALL_SUMMARY,
          problem: "KalNahi couldn't write up this call. It isn't saved yet, so press End call again.",
        });
      },
    },

    tokenFactory: {
      async secondOpinionAudit({ taskTitle, vendorName, amountInr, existingSummary, existingRedFlags, language }) {
        const modelCandidates = ["gemma4", "glm5.3-flash"] as const;
        const system = [
          "You are an independent second-opinion Indian consumer & billing auditor.",
          "KalNahi, an assistant, has already read this document. Check its summary and red flags, and add anything worth checking (hidden fees, waivers, GST/TPA traps, deadlines).",
          "Call the first reading KalNahi's, and never name a model or company behind it. Say that a charge exists only if the summary or flags show it. Otherwise say what to ask.",
          'Return STRICT JSON ONLY: { "verdict": "agree|partial|additional_risk", "confidenceScore": 0.0-1.0, "summary": "...", "additionalFlags": ["..."], "recommendedAction": "..." }',
          `Write every field in ${languageForPrompt(language)}. Keep it concise (under 120 words total).`,
        ].join("\n");

        const user = JSON.stringify({
          taskTitle,
          vendorName,
          amountInr,
          kalNahiSummary: existingSummary.slice(0, 1200),
          kalNahiRedFlags: existingRedFlags.slice(0, 6),
        });

        for (const modelId of modelCandidates) {
          try {
            const res = await sarvamFetch<ChatCompletionResponse>("/v2/chat/completions", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                model: modelId,
                messages: [
                  { role: "system", content: system },
                  { role: "user", content: user },
                ],
                temperature: 0.2,
                max_tokens: 600,
              }),
            });
            const raw = res.choices?.[0]?.message?.content ?? "";
            const parsed = JSON.parse(extractJsonObject(raw)) as {
              verdict?: "agree" | "partial" | "additional_risk";
              confidenceScore?: number;
              summary?: string;
              additionalFlags?: string[];
              recommendedAction?: string;
            };
            return {
              modelUsed: `${modelId} (Token Factory)`,
              verdict: parsed.verdict ?? "agree",
              confidenceScore: clamp01(parsed.confidenceScore ?? 0.85),
              summary: parsed.summary ?? "Second-opinion audit completed.",
              additionalFlags: Array.isArray(parsed.additionalFlags) ? parsed.additionalFlags.slice(0, 4) : [],
              recommendedAction: parsed.recommendedAction ?? "Proceed with written confirmation before paying.",
            };
          } catch (err) {
            if (err instanceof AppError && err.code === "SARVAM_CREDITS_EXHAUSTED") throw err;
            logger.warn("token_factory_model_fallback", { modelId, error: err instanceof Error ? err.message : "unknown" });
          }
        }
        throw new AppError("SARVAM_UPSTREAM_ERROR", "Token Factory second-opinion models are temporarily unavailable.", 502, true);
      },
    },

    dictate: {
      async cleanTranscribe({ buffer, fileName, mimeType, languageHint }) {
        const form = new FormData();
        form.append("file", new Blob([new Uint8Array(buffer)], { type: mimeType }), fileName);
        form.append("language_code", languageHint === "hinglish" ? "hi-IN" : LANGUAGE_TO_BCP47[languageHint]);
        form.append("mode", languageHint === "hinglish" ? "codemix" : "transcribe");
        form.append("style", JSON.stringify({ preset: "clean" }));
        form.append(
          "vocabulary",
          JSON.stringify({
            keyterms: ["Swiggy", "Zomato", "BESCOM", "Apollo", "IndiGo", "Amazon", "Flipkart", "OTP", "PNR", "UTR", "TPA"],
          })
        );

        try {
          const res = await sarvamFetch<DictateApiResponse>("/v2/dictate", {
            method: "POST",
            body: form,
          });
          const raw = (res.transcript ?? res.text ?? "").trim();
          const cleaned = (res.text ?? raw).trim();
          return {
            rawTranscript: raw,
            cleanedText: cleaned,
            detectedLanguage: mapBcp47ToSupported(res.language_code ?? undefined, languageHint),
            corrections: (res.corrections ?? []).map((c) => ({
              heard: c.heard ?? "",
              wrote: c.wrote ?? "",
              source: c.source ?? "dictate",
            })),
            degraded: res.degraded ?? null,
          };
        } catch (err) {
          if (err instanceof AppError && err.code === "SARVAM_CREDITS_EXHAUSTED") throw err;
          // Graceful fallback to Saaras v4 if Dictate hits a transient issue
          logger.warn("dictate_fallback_to_saaras", { error: err instanceof Error ? err.message : "unknown" });
          throw err;
        }
      },
    },

    prism: {
      async scoreTaskStakes({ text, category, hasDocument }) {
        const res = await sarvamFetch<PrismResponse>("/v2/systemone", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: "sarvam-prism",
            state: `Category: ${category} | HasDocument: ${hasDocument} | Task: ${text.slice(0, 1200)}`,
            questions: {
              stakes: {
                type: "score",
                instructions: "How high are the financial, medical, or legal stakes of this task?",
                criteria: ["trivial", "low", "moderate", "high", "critical"],
              },
              urgent: {
                type: "noul",
                instructions: "Does this task involve a near-term deadline or urgent penalty?",
              },
              complex: {
                type: "noul",
                instructions: "Does this input combine multiple steps or intersecting tasks?",
              },
            },
          }),
        });

        const stakesLevel = res.answers?.stakes?.expected_level ?? 2;
        return {
          stakesScore: clamp01(stakesLevel / 4),
          urgencyScore: clamp01(res.answers?.urgent?.noul ?? 0.5),
          complexityScore: clamp01(res.answers?.complex?.noul ?? 0.5),
        };
      },

      async evaluateCallTurn({ utterance, speaker, taskGoal }) {
        // Single zero-output-token forward pass evaluating ALL 5 safety/strategy dimensions at once!
        const res = await sarvamFetch<PrismResponse>("/v2/systemone", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: "sarvam-prism",
            state: `Speaker: ${speaker} | Task goal: ${taskGoal} | Utterance: ${utterance.slice(0, 1000)}`,
            questions: {
              sensitive_data_request: {
                type: "noul",
                instructions: "Does this utterance ask for or reveal OTP, PIN, CVV, Aadhaar, PAN, card details, or passwords?",
              },
              financial_commitment: {
                type: "noul",
                instructions: "Does this utterance ask to pay a fee, accept a voucher/partial settlement, or confirm a money charge?",
              },
              retention_stall: {
                type: "noul",
                instructions: "Is the speaker delaying, putting on hold, or deflecting resolution?",
              },
              coercion_or_urgency: {
                type: "noul",
                instructions: "Does this utterance use threats, fear, account-block warnings, or artificial urgency?",
              },
              goal_alignment: {
                type: "noul",
                instructions: "Is this utterance safe and constructively progressing toward resolving the user's task?",
              },
            },
          }),
        });

        const a = res.answers ?? {};
        const scores: PrismScores = {
          sensitiveDataRequest: clamp01(a.sensitive_data_request?.noul ?? 0.05),
          financialCommitment: clamp01(a.financial_commitment?.noul ?? 0.05),
          retentionStall: clamp01(a.retention_stall?.noul ?? 0.05),
          coercionOrUrgency: clamp01(a.coercion_or_urgency?.noul ?? 0.05),
          goalAlignment: clamp01(a.goal_alignment?.noul ?? 0.8),
          confidence: clamp01(a.sensitive_data_request?.confidence ?? 0.9),
        };
        return scores;
      },
    },

    documentAi: {
      async parseAndExtract({ buffer, fileName, mimeType, language }) {
        const form = new FormData();
        form.append("file", new Blob([new Uint8Array(buffer)], { type: mimeType }), fileName);
        form.append("language", LANGUAGE_TO_BCP47[language]);
        form.append("output_format", "md");

        const job = await sarvamFetch<DocAiJobResponse>("/doc-ai/v1/job/parse", {
          method: "POST",
          body: form,
        });

        const jobId = job.job_id;
        if (!jobId) {
          throw new AppError("SARVAM_UPSTREAM_ERROR", "Document AI did not return a job ID.", 502, true);
        }

        // Bounded polling (max ~15 seconds for interactive UX)
        let done = false;
        for (let attempt = 0; attempt < 10 && !done; attempt++) {
          await new Promise((r) => setTimeout(r, 1500));
          const { status = "" } = await sarvamFetch<DocAiJobResponse>(`/doc-ai/v1/job/${jobId}/status`, { method: "GET" });
          if (/fail|error|reject/i.test(status)) {
            throw new AppError("UNREADABLE_DOCUMENT", "KalNahi couldn't open this file. Try a photo of it, or remove it and type what it says.", 422);
          }
          done = /complete|succeed|done/i.test(status);
        }
        if (!done) {
          throw new AppError(
            "SARVAM_UPSTREAM_ERROR",
            "Reading this file is taking too long. Try again, or add a photo of just the page that matters.",
            502,
            true
          );
        }

        const text = documentText(await sarvamFetch<DocAiResults>(`/doc-ai/v1/job/${jobId}/results`, { method: "GET" }));
        if (!text) {
          throw new AppError(
            "UNREADABLE_DOCUMENT",
            "KalNahi couldn't find any text in this file. Take a sharper photo in good light, or remove it and type what it says.",
            422
          );
        }

        // Nothing reads lostByAgreeing. Writing it down first keeps 105B from telling people to accept a bad offer.
        const facts = await askForJson({
          system: [
            "You read Indian bills, notices and medical papers for someone who finds them hard.",
            todayInIndia(),
            'Return STRICT JSON ONLY: { "docType": "bill|notice|receipt|medical|insurance|general", "vendorName": "string|null", "referenceId": "string|null", "amountInr": number|null, "dueDate": "YYYY-MM-DD|null", "extractedFields": { "Label": "value" }, "redFlags": ["..."], "lostByAgreeing": "string|null", "plainSummary": "...", "ocrConfidence": 0.0-1.0 }',
            "amountInr: the total to pay. For a refund, the full amount the person paid, before any deduction.",
            "extractedFields: the 4 to 8 facts that matter most. Labels in plain words, such as \"Total to pay\", and short values, with amounts like ₹18,450. No lists or nested objects.",
            "redFlags: at most 4, worst first, one short sentence each. Only a real problem with money or time: something billed twice, a charge nobody explains, a deduction, a last date. An empty list is fine.",
            "lostByAgreeing: what the person gives up by accepting what the sender offers, such as the right to a cash refund. null if the paper offers nothing.",
            "plainSummary: two short sentences. What this is and how much, then the most important thing to check. For an offer, that is what they lose by agreeing. Never write that they must accept it.",
            "dueDate: the last day to pay, reply or claim, if it's printed on the paper. The day of the paper itself, or of a visit or a flight, is not one.",
            `Write the labels, redFlags and plainSummary in ${languageForPrompt(language)}, for someone with no legal or medical training.`,
          ].join("\n"),
          user: text.slice(0, 24_000),
          shape: DOCUMENT_FACTS,
          problem: "KalNahi read this file but couldn't make sense of it. Try again, or remove it and type what it says.",
        });

        return { ...facts, rawTextPreview: text.slice(0, 300) };
      },
    },

    speech: {
      async transcribe({ buffer, fileName, mimeType, languageHint }) {
        const form = new FormData();
        form.append("file", new Blob([new Uint8Array(buffer)], { type: mimeType }), fileName);
        form.append("model", "saaras:v4");
        form.append("language_code", languageHint === "hinglish" ? "hi-IN" : LANGUAGE_TO_BCP47[languageHint]);
        form.append("mode", languageHint === "hinglish" ? "codemix" : "transcribe");

        const res = await sarvamFetch<SttResponse>("/speech-to-text", {
          method: "POST",
          body: form,
        });

        return {
          transcript: (res.transcript ?? "").trim(),
          detectedLanguage: mapBcp47ToSupported(res.language_code, languageHint),
          durationMs: 0,
        };
      },

      async synthesize({ text, language, pace }) {
        const clampedPace = Math.max(0.5, Math.min(2.0, pace));
        const res = await sarvamFetch<TtsResponse>("/text-to-speech", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: text.slice(0, 2400),
            target_language_code: LANGUAGE_TO_BCP47[language],
            model: "bulbul:v4-flash",
            speaker: speakerForLanguage(language),
            pace: clampedPace,
            speech_sample_rate: 22050,
          }),
        });

        const firstAudio = res.audios?.[0] ?? null;
        return {
          audioBase64: firstAudio,
          mimeType: "audio/wav",
          durationMs: Math.min(25000, Math.max(1500, Math.round((text.length * 62) / clampedPace))),
          mockFallback: !firstAudio,
        };
      },
    },

    translate: {
      async translateText({ text, sourceLanguage, targetLanguage, mode = "modern-colloquial" }) {
        const res = await sarvamFetch<TranslateResponse>("/translate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            input: text.slice(0, 950),
            source_language_code: sourceLanguage === "auto" ? "auto" : LANGUAGE_TO_BCP47[sourceLanguage],
            target_language_code: LANGUAGE_TO_BCP47[targetLanguage],
            model: "mayura:v1",
            mode,
          }),
        });
        return (res.translated_text ?? text).trim();
      },
    },
  };
}
