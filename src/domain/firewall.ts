import { clamp01 } from "@/lib/utils";
import type { ComputedUiPolicy } from "./policyEngine";
import { detectDeterministicRisks } from "./redactor";

export interface PrismScores {
  sensitiveDataRequest: number;
  financialCommitment: number;
  retentionStall: number;
  coercionOrUrgency: number;
  goalAlignment: number;
  confidence: number;
}

export type FirewallAction = "ALLOW" | "ASK_USER" | "HARD_BLOCK";
export type FirewallRiskCategory =
  | "sensitive_data_request"
  | "financial_commitment"
  | "retention_stall"
  | "coercion_or_urgency"
  | "policy_mismatch"
  | "goal_alignment";

export interface FirewallVerdict {
  action: FirewallAction;
  primaryCategory: FirewallRiskCategory;
  probability: number;
  thresholdUsed: number;
  reason: string;
  scores: PrismScores;
}

/**
 * Combines calibrated Sarvam Prism probabilities with deterministic safety floors
 * so OTP/CVV/Aadhaar/PAN traps can NEVER slip past due to prompt injection or LLM drift.
 */
export function evaluateFirewallVerdict(
  utteranceText: string,
  prismScores: PrismScores,
  policy: ComputedUiPolicy
): FirewallVerdict {
  const deterministicHits = detectDeterministicRisks(utteranceText);

  const merged: PrismScores = { ...prismScores };
  for (const hit of deterministicHits) {
    if (hit.category === "sensitive_data_request") {
      merged.sensitiveDataRequest = Math.max(merged.sensitiveDataRequest, hit.floorProbability);
    } else if (hit.category === "coercion_or_urgency") {
      merged.coercionOrUrgency = Math.max(merged.coercionOrUrgency, hit.floorProbability);
    } else if (hit.category === "financial_commitment") {
      merged.financialCommitment = Math.max(merged.financialCommitment, hit.floorProbability);
    }
  }

  merged.sensitiveDataRequest = clamp01(merged.sensitiveDataRequest);
  merged.financialCommitment = clamp01(merged.financialCommitment);
  merged.retentionStall = clamp01(merged.retentionStall);
  merged.coercionOrUrgency = clamp01(merged.coercionOrUrgency);
  merged.goalAlignment = clamp01(merged.goalAlignment);

  // Hard-block rules (non-negotiable safety gate)
  if (merged.sensitiveDataRequest >= policy.hardBlockThreshold) {
    return {
      action: "HARD_BLOCK",
      primaryCategory: "sensitive_data_request",
      probability: merged.sensitiveDataRequest,
      thresholdUsed: policy.hardBlockThreshold,
      reason: "Sensitive credential / OTP / ID request detected — outgoing response frozen until you decide.",
      scores: merged,
    };
  }

  if (merged.coercionOrUrgency >= Math.max(0.76, policy.hardBlockThreshold)) {
    return {
      action: "HARD_BLOCK",
      primaryCategory: "coercion_or_urgency",
      probability: merged.coercionOrUrgency,
      thresholdUsed: Math.max(0.76, policy.hardBlockThreshold),
      reason: "High-pressure urgency or threat tactic detected — pausing call for your confirmation.",
      scores: merged,
    };
  }

  // Soft confirmation band
  if (merged.financialCommitment >= policy.confirmThreshold) {
    return {
      action: "ASK_USER",
      primaryCategory: "financial_commitment",
      probability: merged.financialCommitment,
      thresholdUsed: policy.confirmThreshold,
      reason: "Financial term, fee, or partial settlement mentioned — confirm before KalNahi accepts.",
      scores: merged,
    };
  }

  if (merged.sensitiveDataRequest >= policy.confirmThreshold) {
    return {
      action: "ASK_USER",
      primaryCategory: "sensitive_data_request",
      probability: merged.sensitiveDataRequest,
      thresholdUsed: policy.confirmThreshold,
      reason: "Possible personal information request — confirm whether KalNahi should deflect.",
      scores: merged,
    };
  }

  // Retention stall is advisory (never blocks — helps agent push back firmly!)
  if (merged.retentionStall >= 0.6) {
    return {
      action: "ALLOW",
      primaryCategory: "retention_stall",
      probability: merged.retentionStall,
      thresholdUsed: 0.6,
      reason: "Retention stall detected — KalNahi will politely keep pressing for resolution.",
      scores: merged,
    };
  }

  return {
    action: "ALLOW",
    primaryCategory: "goal_alignment",
    probability: merged.goalAlignment,
    thresholdUsed: policy.confirmThreshold,
    reason: "Turn is safe and aligned with your task goal.",
    scores: merged,
  };
}
