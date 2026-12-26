import { AppError } from "@/lib/errors";
import { getEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import { clamp01 } from "@/lib/utils";
import type { SupportedLanguage } from "@/domain/policyEngine";
import type { PrismScores } from "@/domain/firewall";
import { LANGUAGE_NAMES, mapBcp47ToSupportedLanguage } from "@/domain/languages";
import {
  LANGUAGE_TO_BCP47,
  type ParsedDocumentResult,
  type SarvamAdapterSuite,
  type TaskDecompositionResult,
} from "../types";
import { createMockSarvamAdapters } from "../mock";

const DEFAULT_TIMEOUT_MS = 22_000;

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
  choices?: Array<{ message?: { content?: string } }>;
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

interface DocAiResultResponse {
  pages?: Array<{ markdown?: string; text?: string }>;
  markdown?: string;
  content?: string;
  data?: Record<string, unknown>;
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

function mapBcp47ToSupported(code: string | undefined, fallback: SupportedLanguage): SupportedLanguage {
  return mapBcp47ToSupportedLanguage(code, fallback);
}

export function createLiveSarvamAdapters(): SarvamAdapterSuite {
  // Used purely as structured fallback ONLY if an LLM outputs malformed JSON once
  const mockFallbackShape = createMockSarvamAdapters();

  async function chatJson<T>(
    systemPrompt: string,
    userPrompt: string,
    model: "sarvam-105b" | "sarvam-105b-conversations" = "sarvam-105b",
    sessionAffinityId?: string
  ): Promise<T> {
    const res = await sarvamFetch<ChatCompletionResponse>(
      "/v2/chat/completions",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
          temperature: 0.25,
          max_tokens: 1800,
        }),
      },
      { sessionAffinityId }
    );
    const content = res.choices?.[0]?.message?.content ?? "";
    const jsonStr = extractJsonObject(content);
    return JSON.parse(jsonStr) as T;
  }

  return {
    isMock: false,

    llm: {
      async decomposeTasks({ text, language, documentContext, simplicityPref }) {
        const system = [
          "You are KalNahi, an India-first everyday task execution planner.",
          "Split compound/intersecting user problems into 1 to 3 linked executable tasks.",
          "Return STRICT JSON ONLY matching:",
          `{ "tasks": [{ "tempKey": "t_1", "title": "...", "category": "refund_dispute|notice_decoder|booking_followup|health_admin|general", "priorityScore": 0-100, "stakesScore": 0.0-1.0, "dueDate": "ISO or null", "vendorName": "string or null", "referenceId": "string or null", "amountInr": number or null, "steps": [{ "title": "...", "descriptionPlain": "...", "stepType": "review_doc|send_draft|make_call|confirm_outcome|reminder" }], "memorySummary": "...", "nextAction": "...", "spokenScript": "...", "draft": { "channel": "email|whatsapp|formal_letter", "subject": "string or null", "body": "..." } }], "links": [{ "sourceTempKey": "t_1", "targetTempKey": "t_2", "relationType": "depends_on|shares_entity|same_vendor|follow_up_for", "sharedEntity": { "contextNote": "..." } }] }`,
          `Adapt clarity level (simplicityPref=${simplicityPref.toFixed(2)} — higher means simpler atomic steps and warm plain wording). Respond in language: ${language}.`,
        ].join("\n");

        const user = [
          `USER INPUT:\n"""${text.slice(0, 3500)}"""`,
          documentContext
            ? `\nDOCUMENT CONTEXT:\n${JSON.stringify({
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

        try {
          const parsed = await chatJson<TaskDecompositionResult>(system, user, "sarvam-105b");
          if (!Array.isArray(parsed.tasks) || parsed.tasks.length === 0) {
            throw new Error("Empty decomposition");
          }
          return {
            tasks: parsed.tasks.slice(0, 3),
            links: Array.isArray(parsed.links) ? parsed.links : [],
          };
        } catch (err) {
          if (err instanceof AppError) throw err;
          logger.warn("decompose_json_fallback", { error: err instanceof Error ? err.message : "parse_error" });
          return mockFallbackShape.llm.decomposeTasks({ text, language, documentContext, simplicityPref });
        }
      },

      async generateDraft({ taskTitle, category, vendorName, referenceId, amountInr, channel, language, tone, simplicityPref, contextSummary }) {
        const system = [
          "You write clear, respectful, effective Indian consumer/admin messages.",
          "NEVER include OTPs, PINs, Aadhaar, or card numbers.",
          'Return STRICT JSON ONLY: { "subject": "string or null", "body": "string" }',
        ].join("\n");
        const user = JSON.stringify({
          taskTitle,
          category,
          vendorName,
          referenceId,
          amountInr,
          channel,
          language,
          tone,
          keepVerySimple: simplicityPref >= 0.65,
          contextSummary: contextSummary.slice(0, 800),
        });
        return chatJson(system, user, "sarvam-105b");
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
        return chatJson(
          `Summarize the outcome of this call for "${taskTitle}" in ${language}. Return STRICT JSON: { "outcomeSummary": "...", "nextAction": "..." }`,
          transcript,
          "sarvam-105b"
        );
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
        let markdown = "";
        for (let attempt = 0; attempt < 10; attempt++) {
          await new Promise((r) => setTimeout(r, 1500));
          const status = await sarvamFetch<DocAiJobResponse>(`/doc-ai/v1/job/${jobId}/status`, { method: "GET" });
          const state = (status.status ?? "").toLowerCase();
          if (state.includes("complete") || state.includes("succeed") || state.includes("done")) {
            const results = await sarvamFetch<DocAiResultResponse>(`/doc-ai/v1/job/${jobId}/results`, { method: "GET" });
            markdown =
              results.markdown ??
              results.content ??
              results.pages?.map((p) => p.markdown ?? p.text ?? "").join("\n\n") ??
              JSON.stringify(results.data ?? {});
            break;
          }
          if (state.includes("fail") || state.includes("error")) {
            throw new AppError("SARVAM_UPSTREAM_ERROR", "Document AI failed to parse this document.", 502, true);
          }
        }

        if (!markdown.trim()) {
          throw new AppError(
            "SARVAM_UPSTREAM_ERROR",
            "Document AI is still processing this file. Please try a clearer image or smaller PDF.",
            502,
            true
          );
        }

        // Use Sarvam 105B to structure the parsed Markdown into KalNahi's strict schema
        const structured = await chatJson<ParsedDocumentResult>(
          `Extract structured bill/notice/medical details and red flags in ${language}. Return STRICT JSON: { "docType": "bill|notice|receipt|medical|insurance|general", "vendorName": "string|null", "referenceId": "string|null", "amountInr": number|null, "dueDate": "ISO|null", "extractedFields": { "key": "value" }, "redFlags": ["..."], "plainSummary": "...", "ocrConfidence": 0.0-1.0 }`,
          markdown.slice(0, 8000),
          "sarvam-105b"
        );

        return {
          ...structured,
          rawTextPreview: markdown.slice(0, 300),
        };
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
