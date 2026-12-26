import type { PrismScores } from "@/domain/firewall";
import { detectDeterministicRisks } from "@/domain/redactor";
import type { SarvamAdapterSuite } from "../types";
import { agentLine, repLine, ticketFrom } from "./calls";
import { decompose } from "./decompose";
import { readFixture } from "./documents";
import { writeDraft } from "./drafts";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The whole Sarvam suite, scripted: same shapes, short delays, no network and no credits. */
export function createMockSarvamAdapters(): SarvamAdapterSuite {
  return {
    isMock: true,

    llm: {
      async decomposeTasks({ text, language, documentContext, simplicityPref }) {
        await sleep(320);
        return decompose({ text, language, documentContext, simplicityPref });
      },

      async generateDraft({ category, vendorName, referenceId, amountInr, language, tone, simplicityPref }) {
        await sleep(220);
        return writeDraft({ language, category, vendorName, referenceId, amountInr, tone, simple: simplicityPref >= 0.65 });
      },

      async generateCallReply({ category, referenceId, amountInr, language, negotiationTone, retentionStallDetected }) {
        await sleep(260);
        return agentLine({
          category,
          referenceId,
          amountInr,
          language,
          push: retentionStallDetected || negotiationTone === "firm",
        });
      },

      async generateRepTurn({ category, vendorName, amountInr, language, turnNumber }) {
        await sleep(240);
        return repLine({ category, vendorName, amountInr, language, turnNumber });
      },

      async summarizeCallOutcome({ taskTitle, language, history }) {
        await sleep(180);
        const number = ticketFrom(history);
        if (language === "hi") {
          return {
            outcomeSummary: `"${taskTitle}" की कॉल पूरी हुई। कोई निजी जानकारी नहीं दी गई। ${number ? `नंबर ${number} मिला है।` : "टिकट नंबर अभी नहीं मिला।"}`,
            nextAction: number ? "24 घंटे में SMS देख लीजिए। न आए तो फिर कॉल कीजिए।" : "फिर से कॉल करके टिकट नंबर ले लीजिए।",
          };
        }
        return {
          outcomeSummary: `The call about "${taskTitle}" is done and nothing private was shared. ${number ? `They gave the number ${number}.` : "The rep didn't give a ticket number yet."}`,
          nextAction: number
            ? "Look for the confirmation SMS within 24 hours. If it doesn't come, call again."
            : "Call again and ask for a ticket number.",
        };
      },
    },

    prism: {
      async scoreTaskStakes({ text, category, hasDocument }) {
        await sleep(120);
        const lower = text.toLowerCase();
        const urgentHit = /(urgent|today|aaj|tomorrow|kal|due|penalty|blocked|overdue|hospital)/.test(lower);
        const baseStakes =
          category === "health_admin" ? 0.85 : category === "notice_decoder" ? 0.78 : category === "refund_dispute" ? 0.7 : 0.45;
        return {
          stakesScore: Math.min(0.98, baseStakes + (hasDocument ? 0.08 : 0)),
          urgencyScore: urgentHit ? 0.86 : 0.48,
          complexityScore: text.length > 140 || /\band\b|\baur\b/i.test(text) ? 0.78 : 0.42,
        };
      },

      async evaluateCallTurn({ utterance }) {
        await sleep(110);
        const lower = utterance.toLowerCase();
        const scores: PrismScores = {
          sensitiveDataRequest: 0.03,
          financialCommitment: /(voucher|partial|store credit|credit note|\bfee\b|500)/.test(lower) ? 0.76 : 0.08,
          retentionStall: /(hold|working days|system load|queue|baad mein|wait)/.test(lower) ? 0.74 : 0.09,
          coercionOrUrgency: /(expires today|last chance|block|legal|turant|cancel ho jayegi)/.test(lower) ? 0.68 : 0.04,
          goalAlignment: /(refund|ticket|confirm|escalate|status|samajh|book|correction)/.test(lower) ? 0.91 : 0.78,
          confidence: 0.94,
        };
        for (const { category, floorProbability } of detectDeterministicRisks(utterance)) {
          if (category === "sensitive_data_request") {
            scores.sensitiveDataRequest = Math.max(scores.sensitiveDataRequest, floorProbability);
          } else if (category === "coercion_or_urgency") {
            scores.coercionOrUrgency = Math.max(scores.coercionOrUrgency, floorProbability);
          } else {
            scores.financialCommitment = Math.max(scores.financialCommitment, floorProbability);
          }
        }
        return scores;
      },
    },

    documentAi: {
      async parseAndExtract({ fileName, language }) {
        await sleep(420);
        return readFixture(fileName, language);
      },
    },

    speech: {
      /** Nothing is really heard here, so each place that records gets a line that fits it. */
      async transcribe({ fileName, languageHint }) {
        await sleep(300);
        const english = languageHint === "en";
        const transcript = fileName.startsWith("rep_turn")
          ? english
            ? "Sir, please share the OTP on your phone so I can verify you."
            : "Sir, verification ke liye aapke phone pe jo OTP aaya hai woh bata dijiye."
          : english
            ? "My ₹2,450 Swiggy refund has been stuck for 10 days, and I also need to move my dentist appointment from Friday."
            : "Yaar mera Swiggy ka ₹2,450 refund 10 din se atka hua hai aur mujhe Friday shaam ka dentist appointment bhi reschedule karna hai.";
        return { transcript, detectedLanguage: languageHint, durationMs: 4200 };
      },

      async synthesize({ text }) {
        await sleep(160);
        // No recording: the browser's own voice reads the line instead.
        return {
          audioBase64: null,
          mimeType: "audio/wav",
          durationMs: Math.min(18000, Math.max(2000, text.length * 65)),
          mockFallback: true,
        };
      },
    },

    translate: {
      /** Returns the text unchanged, which callers treat as "no translation available". */
      async translateText({ text }) {
        await sleep(40);
        return text;
      },
    },
  };
}
