import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLiveSarvamAdapters } from "@/services/sarvam/live";

/** What the live adapters ask the models, checked without the network. Each case comes from a real live answer that was wrong. */
describe("Live prompts", () => {
  let sent: Array<{ role: string; content: string }> = [];

  beforeEach(() => {
    vi.stubEnv("SARVAM_API_KEY", "test-key");
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      sent = (JSON.parse(String(init.body)) as { messages: typeof sent }).messages;
      const content = '{ "verdict": "agree", "confidenceScore": 0.9, "summary": "ok", "additionalFlags": [], "recommendedAction": "ok" }';
      return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
    });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("asks for a second opinion on KalNahi's reading, without naming Sarvam as the one who missed something", async () => {
    await createLiveSarvamAdapters().tokenFactory.secondOpinionAudit({
      taskTitle: "Check the Apollo bill",
      vendorName: "Apollo",
      amountInr: 18450,
      existingSummary: "One pack is charged twice.",
      existingRedFlags: ["Charged twice"],
      language: "hinglish",
    });
    const everything = sent.map((m) => m.content).join("\n");
    expect(everything).not.toMatch(/sarvam/i);
    expect(everything).toMatch(/only if the summary or flags show it/);
    expect(everything).toMatch(/Hinglish \(Hindi mixed with English, in Latin letters\)/);
  });

  it("says who writes a message to whom, because one reminded the reader to renew their own passport", async () => {
    await createLiveSarvamAdapters()
      .llm.generateDraft({
        taskTitle: "Renew passport before March",
        category: "booking_followup",
        vendorName: null,
        referenceId: null,
        amountInr: null,
        channel: "email",
        language: "en",
        tone: "balanced",
        simplicityPref: 0.4,
        contextSummary: "I need to renew my passport before March, and my landlord still has my deposit.",
      })
      .catch(() => null);
    expect(sent[0]?.content).toMatch(/The person sends it in their own name/);
    expect(sent[0]?.content).toMatch(/only about taskTitle/);
  });

  it("tells the call model which language to answer in, whatever the other side speaks", async () => {
    const reply = {
      taskTitle: "Swiggy refund",
      category: "refund_dispute",
      vendorName: "Swiggy",
      referenceId: "ORD-99214",
      amountInr: 2450,
      negotiationTone: "balanced",
      simplicityPref: 0.4,
      history: [],
      latestRepText: "Please wait for a moment.",
      retentionStallDetected: false,
      sessionAffinityId: "test",
    } as const;
    await createLiveSarvamAdapters().llm.generateCallReply({ ...reply, history: [], language: "ta" });
    expect(sent[0]?.content).toMatch(/Reply only in Tamil.*even if the other side speaks another language/);
  });
});
