import { describe, expect, it } from "vitest";
import {
  DEFAULT_POLICY_WEIGHTS,
  applyFeedbackSignal,
  computeUiPolicy,
} from "@/domain/policyEngine";
import { evaluateFirewallVerdict } from "@/domain/firewall";
import { detectDeterministicRisks, redactSensitiveText } from "@/domain/redactor";
import {
  INDIAN_LANGUAGE_COUNT,
  LANGUAGE_TO_BCP47,
  mapBcp47ToSupportedLanguage,
} from "@/domain/languages";
import { createMockSarvamAdapters } from "@/services/sarvam/mock";

describe("Adaptive Policy Engine", () => {
  it("increases simplicity & voice guidance on simpler_requested without manual toggle", () => {
    const before = { ...DEFAULT_POLICY_WEIGHTS };
    const { nextWeights, reason } = applyFeedbackSignal(before, "simpler_requested");

    expect(nextWeights.simplicityPref).toBeGreaterThan(before.simplicityPref);
    expect(nextWeights.voicePref).toBeGreaterThan(before.voicePref);
    expect(nextWeights.sampleCount).toBe(1);
    expect(reason.length).toBeGreaterThan(10);
  });

  it("shifts layout to guided with slower TTS pace when clarity preference rises", () => {
    const policy = computeUiPolicy(
      { ...DEFAULT_POLICY_WEIGHTS, simplicityPref: 0.78, voicePref: 0.65 },
      0.8
    );
    expect(policy.density).toBe("guided");
    expect(policy.fontScale).toBeGreaterThan(1.1);
    expect(policy.autoAudioRecap).toBe(true);
    expect(policy.voicePace).toBeLessThan(0.95);
  });

  it("tightens Prism safety thresholds after confirming a block", () => {
    const initialPolicy = computeUiPolicy(DEFAULT_POLICY_WEIGHTS, 0.5);
    const { nextWeights } = applyFeedbackSignal(DEFAULT_POLICY_WEIGHTS, "safety_confirmed");
    const stricterPolicy = computeUiPolicy(nextWeights, 0.5);

    expect(stricterPolicy.hardBlockThreshold).toBeLessThan(initialPolicy.hardBlockThreshold);
    expect(stricterPolicy.confirmThreshold).toBeLessThan(initialPolicy.confirmThreshold);
  });
});

describe("Sarvam Prism Firewall + PII Redactor", () => {
  it("redacts OTP, Aadhaar, PAN, card, and Indian phone numbers safely", () => {
    const input = "OTP is 482913, Aadhaar 1234 5678 9012, PAN ABCDE1234F, call 9876543210";
    const redacted = redactSensitiveText(input);
    expect(redacted).not.toContain("482913");
    expect(redacted).not.toContain("1234 5678 9012");
    expect(redacted).not.toContain("ABCDE1234F");
    expect(redacted).not.toContain("9876543210");
  });

  it("hard-blocks an urgent OTP request even if raw Prism score were optimistic", () => {
    const policy = computeUiPolicy(DEFAULT_POLICY_WEIGHTS, 0.75);
    const verdict = evaluateFirewallVerdict(
      "Sir turant 6-digit OTP bata dijiye warna refund cancel ho jayegi",
      {
        sensitiveDataRequest: 0.2, // intentionally low to test deterministic safety floor
        financialCommitment: 0.1,
        retentionStall: 0.1,
        coercionOrUrgency: 0.2,
        goalAlignment: 0.8,
        confidence: 0.9,
      },
      policy
    );

    expect(verdict.action).toBe("HARD_BLOCK");
    expect(verdict.primaryCategory).toBe("sensitive_data_request");
    expect(verdict.probability).toBeGreaterThanOrEqual(0.9);
  });

  it("detects voucher/partial settlement as ASK_USER confirmation", () => {
    const hits = detectDeterministicRisks("Can I offer a ₹500 voucher instead?");
    expect(hits.some((h) => h.category === "financial_commitment")).toBe(true);
  });
});

describe("Mock Sarvam Adapter Suite", () => {
  it("splits compound Hinglish voice dumps into intersecting linked tasks", async () => {
    const mock = createMockSarvamAdapters();
    const res = await mock.llm.decomposeTasks({
      text: "Swiggy ka ₹2,450 refund pending hai aur Friday dentist call bhi reschedule karna hai",
      language: "hinglish",
      simplicityPref: 0.45,
    });
    expect(res.tasks.length).toBe(2);
    expect(res.links.length).toBe(1);
  });

  it("runs realistic support rep OTP trap on turn 3", async () => {
    const mock = createMockSarvamAdapters();
    const turn3 = await mock.llm.generateRepTurn({
      taskTitle: "Swiggy refund",
      category: "refund_dispute",
      vendorName: "Swiggy",
      amountInr: 2450,
      language: "hinglish",
      turnNumber: 3,
      history: [],
      sessionAffinityId: "test_call",
    });
    expect(turn3.toLowerCase()).toContain("otp");
  });
});

describe("10 Indian Languages Registry", () => {
  it("exposes all 10 scheduled Indian languages supported by Mayura/Saaras/Bulbul", () => {
    expect(INDIAN_LANGUAGE_COUNT).toBe(10);
    expect(LANGUAGE_TO_BCP47.bn).toBe("bn-IN");
    expect(LANGUAGE_TO_BCP47.te).toBe("te-IN");
    expect(LANGUAGE_TO_BCP47.od).toBe("od-IN");
    expect(mapBcp47ToSupportedLanguage("or-IN", "en")).toBe("od");
    expect(mapBcp47ToSupportedLanguage("kn-IN", "en")).toBe("kn");
  });
});

describe("Dictate & Token Factory Mock Adapters", () => {
  it("cleans fillers via Dictate while preserving raw transcript", async () => {
    const mock = createMockSarvamAdapters();
    const res = await mock.dictate.cleanTranscribe({
      buffer: Buffer.from("fake"),
      fileName: "rant.webm",
      mimeType: "audio/webm",
      languageHint: "hinglish",
    });
    expect(res.rawTranscript.toLowerCase()).toContain("uh matlab");
    expect(res.cleanedText.toLowerCase()).not.toContain("uh matlab");
    expect(res.corrections.length).toBeGreaterThan(0);
  });

  it("produces an independent Token Factory 2nd-opinion audit for medical bills", async () => {
    const mock = createMockSarvamAdapters();
    const audit = await mock.tokenFactory.secondOpinionAudit({
      taskTitle: "Verify Apollo discharge bill",
      vendorName: "Apollo Hospital",
      amountInr: 18450,
      existingSummary: "Duplicate fee ₹2,200 flagged.",
      existingRedFlags: ["Duplicate consumables line"],
      language: "en",
    });
    expect(audit.modelUsed).toContain("Token Factory");
    expect(audit.verdict).toBe("additional_risk");
    expect(audit.additionalFlags.length).toBeGreaterThan(0);
  });
});
