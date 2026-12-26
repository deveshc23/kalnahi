import type { FirewallAction, FirewallRiskCategory } from "./firewall";
import type { FeedbackSignalType, PolicyWeights, TaskCategory } from "./policyEngine";

/** Every internal code that reaches the screen, in the words the interface uses for it. */

export const CATEGORY_LABELS: Record<TaskCategory | "global", string> = {
  global: "Everything",
  refund_dispute: "Refunds",
  health_admin: "Hospital and medical",
  notice_decoder: "Bills and notices",
  booking_followup: "Appointments",
  general: "Other tasks",
};

export const RISK_LABELS: Record<FirewallRiskCategory, string> = {
  sensitive_data_request: "OTP, PIN or ID request",
  coercion_or_urgency: "Threats or false urgency",
  financial_commitment: "Money or voucher offer",
  retention_stall: "Stalling",
  goal_alignment: "Sticking to your request",
  policy_mismatch: "Off your request",
};

export const ACTION_LABELS: Record<FirewallAction, string> = {
  HARD_BLOCK: "Stopped",
  ASK_USER: "Checked with you",
  ALLOW: "Allowed",
};

export const DECISION_LABELS: Record<string, string> = {
  BLOCK_AND_DEFLECT: "You refused",
  APPROVE_ONCE: "You allowed it once",
  TAKE_OVER: "You took over",
};

export const SIGNAL_LABELS: Record<FeedbackSignalType, string> = {
  thumbs_up: "You said it helped",
  thumbs_down: "You said it didn't help",
  simpler_requested: "You asked for simpler",
  repeat_audio: "You replayed the audio",
  draft_edited: "You edited a message",
  language_switched: "You switched language",
  safety_override: "You allowed a request",
  safety_confirmed: "You refused a request",
  reminder_snoozed: "You put a task off",
  call_resolved: "A call finished",
};

export const RELATION_LABELS: Record<string, string> = {
  depends_on: "One depends on the other",
  follow_up_for: "One follows on from the other",
  same_vendor: "Same company",
  shares_entity: "Came from the same note",
};

export type PreferenceKey = Exclude<keyof PolicyWeights, "preferredLanguage" | "sampleCount">;

/** The four things KalNahi learns, each as a line between two ends. */
export const PREFERENCES: ReadonlyArray<{ key: PreferenceKey; label: string; low: string; high: string }> = [
  { key: "simplicityPref", label: "Detail", low: "Short", high: "Step by step" },
  { key: "voicePref", label: "Reading or listening", low: "Reading", high: "Listening" },
  { key: "safetyStrictness", label: "Caution on calls", low: "Relaxed", high: "Strict" },
  { key: "assertivenessPref", label: "Tone on calls", low: "Gentle", high: "Firm" },
];

const SECRETS: ReadonlyArray<[RegExp, string]> = [
  [/\b(otp|one[\s-]?time[\s-]?password)\b/i, "your OTP"],
  [/\bcvv\b/i, "your CVV"],
  [/\baadhaa?r\b/i, "your Aadhaar number"],
  [/\bpan\s*(card|number)\b/i, "your PAN"],
  [/\bpin\b/i, "your PIN"],
  [/\bcard\s*number\b/i, "your card number"],
  [/\bpass(word|code)\b/i, "your password"],
];

/** What the other side asked for, by name when it can be told from their words. */
export function nameSecret(utterance: string): string {
  return SECRETS.find(([pattern]) => pattern.test(utterance))?.[1] ?? "something private";
}

export function percent(value: number): string {
  return `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`;
}
