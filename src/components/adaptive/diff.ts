import type { ComputedUiPolicy, PolicyWeights } from "@/domain/policyEngine";
import { percent } from "@/domain/plainLanguage";
import type { AdaptationDiff } from "./AdaptationDiffToast";

const LAYOUTS: Record<ComputedUiPolicy["density"], string> = {
  compact: "Short lists",
  balanced: "Standard",
  guided: "One step at a time",
};

const TONES: Record<ComputedUiPolicy["negotiationTone"], string> = {
  collaborative: "Gentle",
  balanced: "Balanced",
  firm: "Firm",
};

interface Setup {
  policy: ComputedUiPolicy;
  weights: PolicyWeights;
}

/** The visible differences between two setups, biggest first. Only things that really changed are listed. */
export function describeChange(before: Setup, after: Setup, reason: string): AdaptationDiff {
  const rows: Array<[string, string, string]> = [
    ["Layout", LAYOUTS[before.policy.density], LAYOUTS[after.policy.density]],
    ["Text size", percentOfNormal(before.policy.fontScale), percentOfNormal(after.policy.fontScale)],
    ["Voice speed", `${before.policy.voicePace.toFixed(2)}×`, `${after.policy.voicePace.toFixed(2)}×`],
    ["Detail", percent(before.weights.simplicityPref), percent(after.weights.simplicityPref)],
    ["Listening", percent(before.weights.voicePref), percent(after.weights.voicePref)],
    ["Call tone", TONES[before.policy.negotiationTone], TONES[after.policy.negotiationTone]],
    ["Stops calls at", percent(before.policy.hardBlockThreshold), percent(after.policy.hardBlockThreshold)],
  ];
  return {
    reason,
    changes: rows
      .filter(([, from, to]) => from !== to)
      .slice(0, 3)
      .map(([label, from, to]) => ({ label, before: from, after: to })),
  };
}

function percentOfNormal(scale: number): string {
  return `${Math.round(scale * 100)}%`;
}
