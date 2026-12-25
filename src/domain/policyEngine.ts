import { clamp01 } from "@/lib/utils";
import type { SupportedLanguage } from "./languages";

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
  if (density === "guided") reasons.push("larger step-by-step guided layout");
  if (density === "compact") reasons.push("compact executive cards");
  if (autoAudioRecap) reasons.push(`calm spoken recaps (${voicePace}x pace)`);
  if (effectiveSafety >= 0.7) reasons.push("stricter Prism OTP/money firewall");
  if (negotiationTone === "firm") reasons.push("firmer policy-citing call tone");
  if (taskStakes >= 0.7) reasons.push("elevated stakes auto-boost");

  const reasoningSummary =
    reasons.length > 0
      ? `Auto-tuned: ${reasons.join(" · ")}.`
      : `Balanced defaults (${weights.preferredLanguage.toUpperCase()}) — adapts automatically as you interact.`;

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
      reason = "User requested simpler explanation — shifting toward atomic guided steps & clearer spacing.";
      break;

    case "repeat_audio":
      next.voicePref = clamp01(current.voicePref + alpha * 1.15);
      next.simplicityPref = clamp01(current.simplicityPref + alpha * 0.45);
      reason = "Audio replay detected — boosting spoken recap preference and calmer playback pace.";
      break;

    case "reminder_snoozed":
      next.simplicityPref = clamp01(current.simplicityPref + alpha * 0.55);
      next.voicePref = clamp01(current.voicePref + alpha * 0.45);
      signalValue = -0.3;
      reason = "Task snoozed — breaking next action into smaller frictionless nudges with memory recap.";
      break;

    case "draft_edited":
      if (meta?.editedShorter) {
        next.simplicityPref = clamp01(current.simplicityPref - alpha * 0.5);
        next.assertivenessPref = clamp01(current.assertivenessPref + alpha * 0.45);
        reason = "User trimmed draft shorter — tuning future drafts more concise & direct.";
      } else {
        next.assertivenessPref = clamp01(current.assertivenessPref + alpha * 0.25);
        reason = "User refined draft wording — calibrating future tone toward their edit style.";
      }
      break;

    case "language_switched":
      if (meta?.language) {
        next.preferredLanguage = meta.language;
        reason = `Language preference updated automatically to ${meta.language.toUpperCase()}.`;
      } else {
        reason = "Observed language switch.";
      }
      break;

    case "safety_confirmed":
      next.safetyStrictness = clamp01(current.safetyStrictness + alpha * 0.85);
      reason = "User blocked/confirmed risky turn — tightening Prism firewall threshold proactively.";
      break;

    case "safety_override":
      next.safetyStrictness = clamp01(current.safetyStrictness - alpha * 0.45);
      signalValue = -0.4;
      reason = "User approved borderline action once — slightly relaxing confirm band while keeping hard-block active.";
      break;

    case "call_resolved":
      next.assertivenessPref = clamp01(current.assertivenessPref + alpha * 0.3);
      reason = "Call resolved successfully — reinforcing effective negotiation tone for this task category.";
      break;

    case "thumbs_up":
      reason = "Positive feedback recorded — locking current adaptation balance as effective.";
      break;

    case "thumbs_down":
      signalValue = -1.0;
      next.simplicityPref = clamp01(current.simplicityPref + alpha * 0.4);
      reason = "Negative feedback — increasing clarity & double-checking tone on the next step.";
      break;
  }

  return { nextWeights: next, reason, signalValue };
}
