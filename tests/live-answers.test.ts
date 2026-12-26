import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLiveSarvamAdapters } from "@/services/sarvam/live";

/** What KalNahi does with Sarvam 105B's answers, good and bad. The answers are cut down from real ones. */

type Chat = { model: string; reasoning_effort?: string; max_tokens: number; messages: Array<{ role: string; content: string }> };

const PLAN = {
  tasks: [
    {
      tempKey: "t_1",
      title: "Amazon refund follow-up",
      category: "refund_dispute",
      priorityScore: 85,
      stakesScore: 0.7,
      dueDate: null,
      vendorName: "Amazon",
      referenceId: "408-7719233",
      amountInr: 1899,
      steps: [{ title: "Refund status check", descriptionPlain: "Amazon app par status dekho.", stepType: "review_doc" }],
      memorySummary: "₹1,899 ka refund 2 hafte se pending hai.",
      nextAction: "Amazon app par status check karo.",
      spokenScript: "Amazon refund ka status poochhna hai.",
      draft: { channel: "email", subject: "Pending refund", body: "Namaste, mera refund pending hai." },
    },
    {
      tempKey: "t_2",
      title: "Airtel bill check",
      category: "general",
      priorityScore: 60,
      stakesScore: 0.4,
      dueDate: null,
      vendorName: "Airtel",
      referenceId: null,
      amountInr: 1240,
      steps: [{ title: "Bill dekho", descriptionPlain: "Extra charge kahan laga hai?", stepType: "review_doc" }],
      memorySummary: "Bill zyada lag raha hai.",
      nextAction: "Bill ka detail dekho.",
      spokenScript: "Airtel bill check karna hai.",
      draft: { channel: "whatsapp", subject: null, body: "Namaste, bill breakdown bhej dijiye." },
    },
  ],
  links: [{ sourceTempKey: "t_1", targetTempKey: "t_2", relationType: "shares_entity", sharedEntity: { contextNote: "Ek hi note se" } }],
};

/** All 1,800 tokens went on thinking, so nothing was written. This was half of the live answers. */
const CUT_OFF = { choices: [{ finish_reason: "length", message: { content: "" } }], usage: { completion_tokens_details: { reasoning_tokens: 1799 } } };
const answer = (json: unknown) => ({ choices: [{ finish_reason: "stop", message: { content: typeof json === "string" ? json : JSON.stringify(json) } }] });

let asked: Chat[] = [];
let answers: Array<{ status?: number; body: unknown }> = [];

beforeEach(() => {
  asked = [];
  answers = [];
  vi.stubEnv("SARVAM_API_KEY", "test-key");
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    asked.push(JSON.parse(String(init.body)) as Chat);
    const next = answers.shift();
    if (!next) throw new Error("Asked Sarvam more often than expected");
    return new Response(JSON.stringify(next.body), { status: next.status ?? 200 });
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const plan = (text = "Amazon ka refund nahi aaya, aur Airtel ka bill zyada hai") =>
  createLiveSarvamAdapters().llm.decomposeTasks({ text, language: "hinglish", documentContext: null, simplicityPref: 0.42 });
const rewrite = (currentMessage = "My refund is late.") =>
  createLiveSarvamAdapters().llm.generateDraft({
    taskTitle: "Get the Swiggy refund",
    category: "refund_dispute",
    vendorName: "Swiggy",
    referenceId: "ORD-99214",
    amountInr: 2450,
    channel: "email",
    language: "ta",
    tone: "balanced",
    simplicityPref: 0.42,
    contextSummary: "Refund late",
    currentMessage,
  });

describe("Plans from Sarvam 105B", () => {
  it("shows the plan 105B wrote", async () => {
    answers = [{ body: answer(PLAN) }];
    const result = await plan();
    expect(result.tasks.map((t) => t.title)).toEqual(["Amazon refund follow-up", "Airtel bill check"]);
    expect(result.links).toHaveLength(1);
  });

  it("asks 105B to answer without thinking first, because thinking used up the whole answer", async () => {
    answers = [{ body: answer(PLAN) }, { body: answer({ subject: null, body: "வணக்கம்" }) }];
    await plan();
    await rewrite();
    expect(asked.map((a) => a.reasoning_effort)).toEqual(["none", "none"]);
  });

  it("asks once more when the first answer is cut off", async () => {
    answers = [{ body: CUT_OFF }, { body: answer(PLAN) }];
    expect((await plan()).tasks).toHaveLength(2);
    expect(asked).toHaveLength(2);
  });

  it("says so when both answers are unusable, and never shows a template as if it were a plan", async () => {
    answers = [{ body: CUT_OFF }, { body: answer('{"tasks": [{"title": "Amazon refund') }];
    await expect(plan()).rejects.toMatchObject({ code: "SARVAM_UPSTREAM_ERROR", retryable: true, message: expect.stringMatching(/couldn't make a plan/i) });
    expect(asked).toHaveLength(2);
  });

  it("doesn't ask again when Sarvam is out of credits", async () => {
    answers = [{ status: 402, body: {} }];
    await expect(plan()).rejects.toMatchObject({ code: "SARVAM_CREDITS_EXHAUSTED" });
    expect(asked).toHaveLength(1);
  });

  it("asks again when a task has no steps, since the page can't show it", async () => {
    const [first] = PLAN.tasks;
    answers = [{ body: answer({ tasks: [{ ...first, steps: [] }] }) }, { body: answer(PLAN) }];
    expect((await plan()).tasks).toHaveLength(2);
  });

  it("asks for the message by itself when 105B plans a call and forgets the message", async () => {
    const [first, second] = PLAN.tasks;
    const call = { ...second, vendorName: null, steps: [{ title: "Call karo", descriptionPlain: "", stepType: "make_call" }], draft: null };
    answers = [{ body: answer({ tasks: [first, call] }) }, { body: answer({ subject: null, body: "Namaste, bill ka breakdown chahiye." }) }];
    const result = await plan();
    expect(result.tasks[0]?.draft?.body).toBe(first?.draft.body);
    expect(result.tasks[1]?.draft).toEqual({ channel: "email", subject: null, body: "Namaste, bill ka breakdown chahiye." });
    expect(asked).toHaveLength(2);
  });

  it("asks for the message by itself when a dispute has none, since there is always somebody to write to", async () => {
    const [first] = PLAN.tasks;
    answers = [{ body: answer({ tasks: [{ ...first, draft: null }] }) }, { body: answer({ subject: null, body: "Mera ₹1,899 refund kab aayega?" }) }];
    expect((await plan()).tasks[0]?.draft?.body).toBe("Mera ₹1,899 refund kab aayega?");
  });

  it("asks for the message again when it has a blank to fill in, since it is sent as it is", async () => {
    const [first] = PLAN.tasks;
    const blank = { ...first, draft: { channel: "email", subject: null, body: "I would like to [accept / reject] this offer." } };
    answers = [
      { body: answer({ tasks: [blank] }) },
      { body: answer({ subject: "Refund", body: "Please refund [amount]." }) },
      { body: answer({ subject: "Refund for [order ID]", body: "Please refund the full ₹1,899." }) },
    ];
    expect((await plan()).tasks[0]?.draft).toEqual({ channel: "email", subject: null, body: "Please refund the full ₹1,899." });
  });

  it("drops a signature with a blank name instead of losing the plan over it", async () => {
    const [first] = PLAN.tasks;
    answers = [{ body: answer({ tasks: [{ ...first, draft: { channel: "email", subject: null, body: "Please refund me.\n\nRegards,\n[Your Name]" } }] }) }];
    expect((await plan()).tasks[0]?.draft?.body).toBe("Please refund me.\n\nRegards,");
  });

  it("writes that message from the person's own words, not from a recap that speaks to them", async () => {
    const [first] = PLAN.tasks;
    answers = [{ body: answer({ tasks: [{ ...first, memorySummary: "Your refund is late.", draft: null }] }) }, { body: answer({ subject: null, body: "ok" }) }];
    await plan("Mera Amazon refund nahi aaya");
    const sent = asked[1]?.messages[1]?.content ?? "";
    expect(sent).toContain("Mera Amazon refund nahi aaya");
    expect(sent).not.toContain("Your refund is late.");
  });

  it("doesn't save half a plan when that message can't be written", async () => {
    const [first] = PLAN.tasks;
    const send = { ...first, steps: [{ title: "Message bhejo", descriptionPlain: "", stepType: "send_draft" }], draft: null };
    answers = [{ body: answer({ tasks: [send] }) }, { body: CUT_OFF }, { body: CUT_OFF }];
    await expect(plan()).rejects.toMatchObject({ message: expect.stringMatching(/couldn't make a plan/i) });
  });

  it("accepts a task that needs no message, such as paying a bill", async () => {
    const [first] = PLAN.tasks;
    answers = [{ body: answer({ tasks: [{ ...first, category: "general", draft: null }] }) }];
    expect((await plan()).tasks[0]?.draft).toBeNull();
    expect(asked).toHaveLength(1);
  });

  it("shows a deadline only when the note or the document names it", async () => {
    const [first] = PLAN.tasks;
    const due = (dueDate: string, dueWords: string | null) => ({ ...first, dueDate, dueWords });
    answers = [{ body: answer({ tasks: [due("2027-03-15", "before 15 March"), due("2026-12-30", null), due("2026-12-30", "by Wednesday")] }) }];
    const result = await plan("Renew my passport Before 15 March. The Amazon refund is late too.");
    expect(result.tasks.map((t) => t.dueDate?.slice(0, 10) ?? null)).toEqual(["2027-03-15", null, null]);
    expect(result.tasks[0]).not.toHaveProperty("dueWords");
  });

  describe("on Saturday 26 December", () => {
    beforeEach(() => void vi.useFakeTimers({ now: new Date("2026-12-26T06:00:00Z"), toFake: ["Date"] }));
    afterEach(() => void vi.useRealTimers());

    it.each([
      ["Friday tak", { dueWeekday: "Friday", dueDate: "2026-12-25" }, "2027-01-01"],
      ["Friday se pehle", { dueWeekday: "Friday", dueBefore: true, dueDate: null }, "2026-12-31"],
      ["Friday 15 January", { dueWeekday: "Friday", dueDate: "2027-01-15" }, "2027-01-15"],
      ["before March", { dueWeekday: null, dueBefore: true, dueDate: "2027-03" }, "2027-02-28"],
      ["by the end of January", { dueWeekday: null, dueBefore: false, dueDate: "2027-01" }, "2027-01-31"],
      ["फरवरी से पहले", { dueWeekday: null, dueBefore: true, dueDate: "2026-02" }, "2027-01-31"],
      ["due since 20 December", { dueWeekday: null, dueBefore: false, dueDate: "2026-12-20" }, "2026-12-20"],
    ])("counts the days for \"%s\" itself, because 105B gets them wrong", async (dueWords, facts, due) => {
      const [first] = PLAN.tasks;
      answers = [{ body: answer({ tasks: [{ ...first, dueWords, ...facts }] }) }];
      const [task] = (await plan(`The bill: ${dueWords}.`)).tasks;
      expect(task?.dueDate?.slice(0, 10)).toBe(due);
      expect(Object.keys(task ?? {}).filter((name) => name.startsWith("due"))).toEqual(["dueDate"]);
    });
  });

  describe("about a document that is due on 27 December", () => {
    const planForBill = async (dueDate: string | null, dueWords: string | null) => {
      const [first, second] = PLAN.tasks;
      answers = [{ body: answer({ tasks: [{ ...first, dueDate, dueWords }, second] }) }];
      const result = await createLiveSarvamAdapters().llm.decomposeTasks({
        text: "Check this bill",
        language: "en",
        simplicityPref: 0.42,
        documentContext: {
          docType: "medical",
          vendorName: "Apollo",
          referenceId: null,
          amountInr: 18450,
          dueDate: "2026-12-27T00:00:00.000Z",
          extractedFields: {},
          redFlags: ["One pack is charged twice. Ask within 48 hours, and at the latest by 24 December."],
          plainSummary: "A hospital bill.",
          ocrConfidence: 0.9,
          rawTextPreview: "",
        },
      });
      return result.tasks.map((t) => t.dueDate?.slice(0, 10) ?? null);
    };

    it("never shows a later deadline than the one on the paper", async () => {
      expect(await planForBill("2026-12-28", "within 48 hours")).toEqual(["2026-12-27", null]);
      expect(await planForBill(null, null)).toEqual(["2026-12-27", null]);
    });

    it("keeps an earlier one that the document names", async () => {
      expect(await planForBill("2026-12-24", "by 24 December")).toEqual(["2026-12-24", null]);
    });
  });

  it("repairs small slips instead of losing the plan", async () => {
    const [first] = PLAN.tasks;
    const slips = {
      ...first,
      category: "refund",
      priorityScore: 140,
      stakesScore: "high",
      dueDate: "soon",
      vendorName: "null",
      amountInr: "₹1,899",
      steps: [{ title: "Call karo", descriptionPlain: "Customer care", stepType: "phone" }],
      draft: { channel: "sms", subject: "", body: "Namaste" },
    };
    answers = [{ body: answer({ tasks: [slips], links: [{ sourceTempKey: "t_1", targetTempKey: "t_1", relationType: "???" }] }) }];
    const result = await plan();
    expect(result.tasks[0]).toMatchObject({
      category: "general",
      priorityScore: 100,
      stakesScore: 0.4,
      dueDate: null,
      vendorName: null,
      amountInr: 1899,
      draft: { channel: "email", subject: null, body: "Namaste" },
    });
    expect(result.tasks[0]?.steps[0]?.stepType).toBe("review_doc");
  });

  it("knows today's date, so it doesn't invent a deadline in 2024", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-26T20:00:00Z"), toFake: ["Date"] });
    answers = [{ body: answer(PLAN) }];
    await plan();
    vi.useRealTimers();
    // Already the 27th in India.
    expect(asked[0]?.messages[0]?.content).toMatch(/Today is Sunday,? 27 December 2026/);
  });
});

describe("Rewriting a message", () => {
  it("keeps the old message and says so when 105B's answers are unusable", async () => {
    answers = [{ body: CUT_OFF }, { body: answer({ subject: "Refund", body: "" }) }];
    await expect(rewrite()).rejects.toMatchObject({ code: "SARVAM_UPSTREAM_ERROR", message: expect.stringMatching(/couldn't rewrite/i) });
  });

  it("asks again when 105B adds a blank to fill in", async () => {
    answers = [{ body: answer({ subject: null, body: "[உங்கள் பெயர்] நன்றி" }) }, { body: answer({ subject: null, body: "நன்றி" }) }];
    expect((await rewrite("Thank you")).body).toBe("நன்றி");
  });

  it("keeps brackets that the person's own message has, because refusing those would refuse every answer", async () => {
    answers = [{ body: answer({ subject: null, body: "நன்றி,\n[உங்கள் பெயர்]" }) }];
    expect((await rewrite("Thank you,\n[Your Name]")).body).toBe("நன்றி,\n[உங்கள் பெயர்]");
  });
});

describe("Saving a call", () => {
  const save = () =>
    createLiveSarvamAdapters().llm.summarizeCallOutcome({
      taskTitle: "Get the Swiggy refund",
      language: "hinglish",
      history: [{ speaker: "rep", text: "Ticket SW-44712 bana diya hai, 3 din mein paisa aa jayega." }],
    });

  it("asks once more when the first answer is cut off", async () => {
    answers = [{ body: CUT_OFF }, { body: answer({ outcomeSummary: "Swiggy ne voucher offer kiya, KalNahi ne mana kar diya." }) }];
    expect(await save()).toEqual({ outcomeSummary: "Swiggy ne voucher offer kiya, KalNahi ne mana kar diya." });
  });

  it("says that the call isn't saved yet when both answers are unusable", async () => {
    answers = [{ body: CUT_OFF }, { body: CUT_OFF }];
    await expect(save()).rejects.toMatchObject({ code: "SARVAM_UPSTREAM_ERROR", message: expect.stringMatching(/couldn't write up this call/i) });
  });

  it("tells 105B that nothing was really promised, so it doesn't tell the person to wait", async () => {
    answers = [{ body: answer({ outcomeSummary: "Practice ho gayi." }) }];
    await save();
    const prompt = asked[0]?.messages[0]?.content;
    expect(prompt).toMatch(/practice/i);
    expect(prompt).toMatch(/Hinglish \(Hindi mixed with English, in Latin letters\)/);
    expect(prompt).not.toMatch(/nextAction/);
  });
});
