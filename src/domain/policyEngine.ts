import { clamp01 } from "@/lib/utils";
import { LANGUAGE_NAMES, type SupportedLanguage } from "./languages";

export type { SupportedLanguage };

export type TaskCategory =
  | "refund_dispute"
  | "notice_decoder"
  | "booking_followup"
  | "health_admin"
  | "general";

export type FeedbackSignalType =
  | "thumbs_up"
  | "thumbs_down"
  | "simpler_requested"
  | "repeat_audio"
  | "draft_edited"
  | "language_switched"
  | "safety_override"
  | "safety_confirmed"
  | "reminder_snoozed"
  | "call_resolved";

export interface PolicyWeights {
  simplicityPref: number;
  voicePref: number;
  safetyStrictness: number;
  assertivenessPref: number;
  preferredLanguage: SupportedLanguage;
  sampleCount: number;
}

export interface ComputedUiPolicy {
  density: "compact" | "balanced" | "guided";
  fontScale: number;
  autoAudioRecap: boolean;
  voicePace: number;
  stepGranularity: "concise" | "standard" | "atomic";
  preferredLanguage: SupportedLanguage;
  negotiationTone: "collaborative" | "balanced" | "firm";
  confirmThreshold: number;
  hardBlockThreshold: number;
  reasoningSummary: string;
}

export const DEFAULT_POLICY_WEIGHTS: PolicyWeights = {
  simplicityPref: 0.42,
  voicePref: 0.35,
  safetyStrictness: 0.62,
  assertivenessPref: 0.55,
  preferredLanguage: "hinglish",
  sampleCount: 0,
};

/**
 * Pure deterministic mapping from learned policy weights + task stakes
 * into concrete UI, voice, tone, and Prism firewall thresholds.
 * Zero manual mode toggles — every setting emerges continuously from context & feedback.
 */
export function computeUiPolicy(weights: PolicyWeights, taskStakes = 0.4): ComputedUiPolicy {
  const effectiveSimplicity = clamp01(weights.simplicityPref + (taskStakes >= 0.7 ? 0.14 : 0));
  const effectiveSafety = clamp01(weights.safetyStrictness + (taskStakes >= 0.7 ? 0.12 : 0));

  const density: ComputedUiPolicy["density"] =
    effectiveSimplicity >= 0.68 ? "guided" : effectiveSimplicity <= 0.3 ? "compact" : "balanced";

  const fontScale =
    density === "guided" ? 1.14 : density === "compact" ? 0.96 : 1.02;

  const stepGranularity: ComputedUiPolicy["stepGranularity"] =
    effectiveSimplicity >= 0.65 ? "atomic" : effectiveSimplicity <= 0.32 ? "concise" : "standard";

  const autoAudioRecap = weights.voicePref >= 0.55;
  // Bulbul v4-flash supports pace in [0.5, 2.0]; slow down subtly when clarity/voice guidance rises
  const voicePace = Number(
    (effectiveSimplicity >= 0.68 ? 0.9 : effectiveSimplicity <= 0.3 ? 1.08 : 0.98).toFixed(2)
  );

  const negotiationTone: ComputedUiPolicy["negotiationTone"] =
    weights.assertivenessPref >= 0.68
      ? "firm"
      : weights.assertivenessPref <= 0.38
        ? "collaborative"
        : "balanced";

  // Higher safetyStrictness -> LOWER probability threshold needed to trigger Confirm / Hard Block
  const confirmThreshold = clamp01(0.66 - effectiveSafety * 0.28); // range ~[0.38, 0.66]
  const hardBlockThreshold = clamp01(0.86 - effectiveSafety * 0.22); // range ~[0.64, 0.86]

  const reasons: string[] = [];
  if (density === "guided") reasons.push("one step at a time in larger text");
  if (density === "compact") reasons.push("short, dense lists");
  if (autoAudioRecap) reasons.push("spoken recaps first");
  if (effectiveSafety >= 0.7) reasons.push("extra strict about OTP and money requests");
  if (negotiationTone === "firm") reasons.push("a firmer tone on calls");
  
  const reasoningSummary =
    reasons.length > 0
      ? `Set up for you: ${reasons.join(", ")}.`
      : "Standard setup for now. It changes as you use it.";

  return {
    density,
    fontScale,
    autoAudioRecap,
    voicePace,
    stepGranularity,
    preferredLanguage: weights.preferredLanguage,
    negotiationTone,
    confirmThreshold,
    hardBlockThreshold,
    reasoningSummary,
  };
}

export interface PolicyUpdateResult {
  nextWeights: PolicyWeights;
  reason: string;
  signalValue: number;
}

/**
 * Closed-loop contextual feedback update (bounded exponential step).
 * Transparent, auditable, fast — updates immediately in DB on every interaction.
 */
export function applyFeedbackSignal(
  current: PolicyWeights,
  signal: FeedbackSignalType,
  meta?: { language?: SupportedLanguage; editedShorter?: boolean }
): PolicyUpdateResult {
  // Decaying learning rate stabilizes weights over time while staying responsive early
  const alpha = Math.max(0.08, 0.22 / (1 + current.sampleCount * 0.12));
  const next: PolicyWeights = {
    ...current,
    sampleCount: current.sampleCount + 1,
  };

  let reason = "";
  let signalValue = 1.0;

  switch (signal) {
    case "simpler_requested":
      next.simplicityPref = clamp01(current.simplicityPref + alpha * 1.15);
      next.voicePref = clamp01(current.voicePref + alpha * 0.35);
      reason = "You asked for simpler, so KalNahi now leans towards smaller steps, larger text and a slower voice.";
      break;

    case "repeat_audio":
      next.voicePref = clamp01(current.voicePref + alpha * 1.15);
      next.simplicityPref = clamp01(current.simplicityPref + alpha * 0.45);
      reason = "You replayed the audio, so spoken recaps matter more now and the pace gets calmer.";
      break;

    case "reminder_snoozed":
      next.simplicityPref = clamp01(current.simplicityPref + alpha * 0.55);
      next.voicePref = clamp01(current.voicePref + alpha * 0.45);
      signalValue = -0.3;
      reason = "You put this off, so the next step gets smaller and starts with a short recap.";
      break;

    case "draft_edited":
      if (meta?.editedShorter) {
        next.simplicityPref = clamp01(current.simplicityPref - alpha * 0.5);
        next.assertivenessPref = clamp01(current.assertivenessPref + alpha * 0.45);
        reason = "You cut the message down, so future drafts will be shorter and more direct.";
      } else {
        next.assertivenessPref = clamp01(current.assertivenessPref + alpha * 0.25);
        reason = "You reworked the message, so future drafts will be a little firmer.";
      }
      break;

    case "language_switched":
      if (meta?.language) {
        next.preferredLanguage = meta.language;
        reason = `You switched to ${LANGUAGE_NAMES[meta.language]}, so new drafts, recaps and calls will use it.`;
      } else {
        reason = "You switched language.";
      }
      break;

    case "safety_confirmed":
      next.safetyStrictness = clamp01(current.safetyStrictness + alpha * 0.85);
      reason = "You refused a risky request, so KalNahi will stop calls a little sooner.";
      break;

    case "safety_override":
      next.safetyStrictness = clamp01(current.safetyStrictness - alpha * 0.45);
      signalValue = -0.4;
      reason = "You allowed this once, so KalNahi will check with you a little less. Any mention of an OTP or PIN still stops the call.";
      break;

    case "call_resolved":
      next.assertivenessPref = clamp01(current.assertivenessPref + alpha * 0.3);
      reason = "The call finished, so KalNahi will keep a similar, slightly firmer tone next time.";
      break;

    case "thumbs_up":
      reason = "You said this helped, so KalNahi will keep things as they are.";
      break;

    case "thumbs_down":
      signalValue = -1.0;
      next.simplicityPref = clamp01(current.simplicityPref + alpha * 0.4);
      reason = "You said this didn't help, so the next step will be clearer and more detailed.";
      break;
  }

  return { nextWeights: next, reason, signalValue };
}
