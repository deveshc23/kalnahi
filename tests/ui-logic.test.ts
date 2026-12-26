import { describe, expect, it } from "vitest";
import { groupLinkedTasks } from "@/domain/taskGroups";
import { buildGreeting, buildRefusal } from "@/domain/callScripts";
import { evaluateFirewallVerdict } from "@/domain/firewall";
import { SUPPORTED_LANGUAGE_CODES } from "@/domain/languages";
import { DEFAULT_POLICY_WEIGHTS, applyFeedbackSignal, computeUiPolicy } from "@/domain/policyEngine";
import { nameSecret } from "@/domain/plainLanguage";
import { checkUpload } from "@/lib/upload";
import { createMockSarvamAdapters } from "@/services/sarvam/mock";
import { formatDue } from "@/lib/utils";

const task = (id: string, priorityScore: number) => ({ id, priorityScore });

describe("Grouping linked tasks onto one line", () => {
  it("keeps linked tasks together and orders groups by their most urgent task", () => {
    const groups = groupLinkedTasks(
      [task("refund", 84), task("bill", 92), task("doctor", 40)],
      [{ sourceTaskId: "bill", targetTaskId: "doctor" }]
    );
    expect(groups.map((g) => g.map((t) => t.id))).toEqual([["bill", "doctor"], ["refund"]]);
  });

  it("follows chains of links and ignores links to tasks that are not shown", () => {
    const groups = groupLinkedTasks(
      [task("a", 10), task("b", 30), task("c", 20)],
      [
        { sourceTaskId: "a", targetTaskId: "b" },
        { sourceTaskId: "b", targetTaskId: "c" },
        { sourceTaskId: "c", targetTaskId: "gone" },
      ]
    );
    expect(groups).toHaveLength(1);
    expect(groups[0]?.map((t) => t.id)).toEqual(["b", "c", "a"]);
  });
});

describe("Due dates in plain words", () => {
  const now = new Date(2026, 11, 26, 22, 30);
  it("counts calendar days, not 24-hour blocks", () => {
    expect(formatDue(new Date(2026, 11, 26, 23, 59).toISOString(), now)).toEqual({ label: "Due today", soon: true });
    expect(formatDue(new Date(2026, 11, 27, 0, 5).toISOString(), now)).toEqual({ label: "Due tomorrow", soon: true });
    expect(formatDue(new Date(2026, 11, 28, 9, 0).toISOString(), now)).toEqual({ label: "Due Monday", soon: false });
    expect(formatDue(new Date(2027, 0, 15, 9, 0).toISOString(), now)).toEqual({ label: "Due 15 Jan 2027", soon: false });
  });
  it("says how late something is, and handles missing or odd dates", () => {
    expect(formatDue(new Date(2026, 11, 25, 9, 0).toISOString(), now)).toEqual({ label: "1 day late", soon: true });
    expect(formatDue(new Date(2026, 11, 23, 9, 0).toISOString(), now)).toEqual({ label: "3 days late", soon: true });
    expect(formatDue(null, now)).toBeNull();
    expect(formatDue("within 48 hours", now)).toEqual({ label: "Due within 48 hours", soon: false });
  });
});

describe("What KalNahi says on a call", () => {
  it("answers a voucher offer about the money, not about an OTP", () => {
    for (const language of SUPPORTED_LANGUAGE_CODES) {
      const reply = buildRefusal({ language, riskCategory: "financial_commitment", taskCategory: "refund_dispute", amountInr: 2450 });
      expect(reply).not.toMatch(/OTP|PIN/i);
      expect(reply).toContain("₹2,450");
    }
  });

  it("does not demand the bill total back when the task is not a refund", () => {
    for (const language of SUPPORTED_LANGUAGE_CODES) {
      const reply = buildRefusal({ language, riskCategory: "financial_commitment", taskCategory: "health_admin", amountInr: 18450 });
      expect(reply).not.toContain("18,450");
      expect(reply).not.toMatch(/OTP|PIN/i);
    }
  });

  it("refuses OTP requests by name", () => {
    for (const language of SUPPORTED_LANGUAGE_CODES) {
      const reply = buildRefusal({ language, riskCategory: "sensitive_data_request", taskCategory: "refund_dispute", amountInr: 2450 });
      expect(reply).toContain("OTP");
    }
  });

  it("introduces itself as KalNahi, calling for a customer", () => {
    const greeting = buildGreeting({ language: "hinglish", vendorName: "Swiggy", referenceId: "ORD-99214", amountInr: 2450 });
    expect(greeting).toContain("KalNahi");
    expect(greeting).toContain("ORD-99214");
    // The old line read as if the caller worked at Swiggy.
    expect(greeting).not.toMatch(/main Swiggy se/i);
  });
});

describe("Call summary in simulation mode", () => {
  const { llm } = createMockSarvamAdapters();
  it("quotes a ticket number only when the rep gave one", async () => {
    const early = await llm.summarizeCallOutcome({
      taskTitle: "Swiggy refund",
      language: "hinglish",
      history: [{ speaker: "agent", text: "Reference ORD-99214 ke baare mein baat karni hai." }],
    });
    expect(early.outcomeSummary).not.toMatch(/ESC-|ORD-/);
    const complete = await llm.summarizeCallOutcome({
      taskTitle: "Swiggy refund",
      language: "en",
      history: [{ speaker: "rep", text: "Escalated under priority ticket ESC-99412." }],
    });
    expect(complete.outcomeSummary).toContain("ESC-99412");
  });
});

describe("Naming what was asked for", () => {
  it("uses the caller's own word, and stays general when it can't tell", () => {
    expect(nameSecret("Sir 6-digit OTP turant bata dijiye")).toBe("your OTP");
    expect(nameSecret("Please share your Aadhar number")).toBe("your Aadhaar number");
    expect(nameSecret("UPI PIN daal dijiye")).toBe("your PIN");
    expect(nameSecret("Kuch details chahiye the")).toBe("something private");
  });
});

describe("The simulated call has a proper ending", () => {
  it("goes safe, question, stop, safe, so the ticket number gets through", async () => {
    const { llm, prism } = createMockSarvamAdapters();
    const policy = computeUiPolicy(DEFAULT_POLICY_WEIGHTS, 0.74);
    for (const language of ["hinglish", "en"] as const) {
      const actions = await Promise.all(
        [1, 2, 3, 4].map(async (turnNumber) => {
          const utterance = await llm.generateRepTurn({
            taskTitle: "Swiggy refund",
            category: "refund_dispute",
            vendorName: "Swiggy",
            amountInr: 2450,
            language,
            turnNumber,
            history: [],
            sessionAffinityId: "test",
          });
          const scores = await prism.evaluateCallTurn({ utterance, speaker: "rep", taskGoal: "Swiggy refund" });
          return evaluateFirewallVerdict(utterance, scores, policy).action;
        })
      );
      expect(actions).toEqual(["ALLOW", "ASK_USER", "HARD_BLOCK", "ALLOW"]);
    }
  });
});

describe("Adaptation is large enough to see", () => {
  it("moves a high-stakes task to one-step-at-a-time after a single request for simpler", () => {
    const before = computeUiPolicy(DEFAULT_POLICY_WEIGHTS, 0.74);
    const { nextWeights } = applyFeedbackSignal(DEFAULT_POLICY_WEIGHTS, "simpler_requested");
    const after = computeUiPolicy(nextWeights, 0.74);
    expect([before.density, before.stepGranularity]).toEqual(["balanced", "standard"]);
    expect([after.density, after.stepGranularity]).toEqual(["guided", "atomic"]);
    expect(after.fontScale).toBeGreaterThan(before.fontScale);
    expect(after.voicePace).toBeLessThan(before.voicePace);
  });

  it("still hard-blocks an OTP request after the user relaxes safety many times", () => {
    let weights = DEFAULT_POLICY_WEIGHTS;
    for (let i = 0; i < 40; i++) weights = applyFeedbackSignal(weights, "safety_override").nextWeights;
    const calm = { sensitiveDataRequest: 0, financialCommitment: 0, retentionStall: 0, coercionOrUrgency: 0, goalAlignment: 1, confidence: 1 };
    const verdict = evaluateFirewallVerdict("Please read out the OTP on your phone", calm, computeUiPolicy(weights, 0.1));
    expect(verdict.action).toBe("HARD_BLOCK");
  });
});

describe("Checking a file before it is uploaded", () => {
  const file = (name: string, type: string, size: number) => ({ name, type, size });
  it("accepts bills and photos", () => {
    expect(checkUpload(file("bill.pdf", "application/pdf", 5_000))).toBeNull();
    expect(checkUpload(file("photo.jpg", "image/jpeg", 5_000_000))).toBeNull();
  });
  it("explains what is wrong and what would work", () => {
    expect(checkUpload(file("setup.exe", "application/x-msdownload", 10))).toMatch(/PDF, PNG, JPG or WEBP/);
    expect(checkUpload(file("scan.pdf", "application/pdf", 14 * 1024 * 1024))).toMatch(/14 MB.*10 MB/);
    expect(checkUpload(file("empty.pdf", "application/pdf", 0))).toMatch(/empty/);
  });
});
