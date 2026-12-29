import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLiveSarvamAdapters } from "@/services/sarvam/live";
import type { ParsedDocumentResult, PlanSoFar } from "@/services/sarvam/types";
import { streamed } from "./fixtures/streams";

/** People read 105B's answer while it is being written. What is saved is the same as without that. */

const step = (title: string, stepType = "review_doc") => ({ title, descriptionPlain: "", stepType });
const task = (n: number, more: object = {}) => ({
  tempKey: `t_${n}`,
  title: `Task number ${n}`,
  category: "refund_dispute",
  vendorName: `Company ${n}`,
  referenceId: null,
  amountInr: 1899,
  steps: [step("Look at the order"), step("Send the message", "send_draft")],
  memorySummary: "It is late.",
  nextAction: "Look at it.",
  spokenScript: "It is late.",
  draft: { channel: "email", subject: "Refund", body: "Hello, please send my ₹1,899 back." },
  ...more,
});
const PLAN = { tasks: [task(1), task(2, { category: "booking_followup" })], links: [] };
const whole = (answer: unknown) => Response.json({ choices: [{ finish_reason: "stop", message: { content: typeof answer === "string" ? answer : JSON.stringify(answer) } }] });

type Chat = { stream?: boolean; stream_options?: object; messages: Array<{ content: string }> };
let chats: Chat[] = [];
let prism: string[][] = [];
let judged: Record<string, number> = {};
/** What 105B answers, one after the other. */
let answers: Array<(chat: Chat) => Response | Promise<Response>> = [];

beforeEach(() => {
  chats = [];
  prism = [];
  judged = {};
  answers = [];
  vi.stubEnv("SARVAM_API_KEY", "test-key");
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url.endsWith("/v2/systemone")) {
      const { questions } = JSON.parse(String(init.body)) as { questions: Record<string, unknown> };
      prism.push(Object.keys(questions));
      return Response.json({ answers: Object.fromEntries(Object.keys(questions).map((name) => [name, { noul: judged[name] ?? 0.4 }])) });
    }
    const chat = JSON.parse(String(init.body)) as Chat;
    chats.push(chat);
    const answer = answers.shift();
    if (!answer) throw new Error("Asked Sarvam more often than expected");
    return answer(chat);
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Long enough for the next look at the words. */
const aMoment = () => new Promise<void>((resolve) => setTimeout(resolve, 45));

async function plan(text = "Two refunds are late", withProgress = true) {
  const seen: PlanSoFar[] = [];
  const result = await createLiveSarvamAdapters().llm.decomposeTasks({
    text,
    language: "en",
    documentContext: null,
    simplicityPref: 0.42,
    ...(withProgress && { onProgress: (soFar: PlanSoFar) => seen.push(structuredClone(soFar)) }),
  });
  return { result, seen };
}

describe("A plan that is still being written", () => {
  it("is shown word by word, and ends as what is saved", async () => {
    answers = [() => streamed(JSON.stringify(PLAN), { size: 120, pause: aMoment })];
    const { result, seen } = await plan();
    expect(chats[0]).toMatchObject({ stream: true, stream_options: { include_usage: true }, reasoning_effort: "none" });
    expect(seen.length).toBeGreaterThan(5);
    expect(seen.find((p) => p.tasks.length > 0)!.tasks).toHaveLength(1);
    expect(seen.at(-1)!.tasks).toEqual(
      result.tasks.map((t) => ({ title: t.title, category: t.category, steps: t.steps.map((s) => ({ title: s.title, detail: s.descriptionPlain })), next: t.nextAction, message: t.draft!.body }))
    );
    // Nothing that was shown is taken back.
    for (const { tasks } of seen) tasks.forEach((t, i) => expect(result.tasks[i]!.title.startsWith(t.title)).toBe(true));
  });

  it("is the same plan as in one piece, for the same number of requests", async () => {
    answers = [() => streamed(JSON.stringify(PLAN))];
    const { result } = await plan();
    const asked = [chats.length, prism.length];
    chats = [];
    prism = [];
    answers = [() => whole(PLAN)];
    expect((await plan(undefined, false)).result).toEqual(result);
    expect(chats[0]!.stream).toBeUndefined();
    expect([chats.length, prism.length]).toEqual(asked);
  });

  it("never shows half an amount, a blank, or a number that the note doesn't have", async () => {
    const odd = { tasks: [task(1, { title: "Refund for XY8K2026", draft: { channel: "email", subject: null, body: "Send ₹2,450 back.\n\nThanks,\n[Your Name]" } })], links: [] };
    answers = [() => streamed(JSON.stringify(odd), { size: 9, pause: () => new Promise((r) => setTimeout(r, 41)) })];
    const { result, seen } = await plan("PNR XY8K2P, ₹2,450 pending");
    expect(result.tasks[0]!.title).toBe("Refund for XY8K2P");
    for (const { tasks } of seen) {
      expect(["", "Refund", "Refund for", "Refund for XY8K2P"]).toContain(tasks[0]?.title ?? "");
      expect(tasks[0]?.message ?? "").not.toMatch(/\[|₹2(?!,450)/);
    }
  });

  it("shows no message that Prism has ruled out", async () => {
    judged = { owes_something: 0.05, reason_to_write: 0.05, wants_to_write: 0.05 };
    answers = [() => streamed(JSON.stringify(PLAN), { size: 200, pause: aMoment })];
    const { result, seen } = await plan("Pay two bills");
    expect(result.tasks.map((t) => t.draft)).toEqual([null, null]);
    expect(seen.flatMap((p) => p.tasks.map((t) => t.message)).filter(Boolean)).toEqual([]);
  });

  it("names the kind of a task as soon as it is settled, so that the stakes can be weighed meanwhile", async () => {
    answers = [() => streamed(JSON.stringify(PLAN), { size: 60, pause: aMoment })];
    const { seen } = await plan();
    const known = seen.findIndex((p) => p.tasks[0]?.category === "refund_dispute");
    expect(known).toBeGreaterThan(-1);
    expect(known).toBeLessThan(seen.findIndex((p) => (p.tasks[0]?.message ?? "") !== ""));
    expect(seen.every((p) => p.tasks.every((t) => t.category === null || ["refund_dispute", "booking_followup"].includes(t.category)))).toBe(true);
  });
});

describe("Between the steps and the message", () => {
  it("shows what 105B writes there, so that the screen doesn't stand still", async () => {
    const steps = [{ title: "Look at the order", descriptionPlain: "It is under Orders in the app.", stepType: "review_doc" }];
    answers = [() => streamed(JSON.stringify({ tasks: [task(1, { steps, nextAction: "Open the app now." })], links: [] }), { size: 25, pause: aMoment })];
    const { result, seen } = await plan();
    const before = seen.flatMap((p) => p.tasks).filter((t) => t.steps.length > 0 && t.message === "");
    expect(before.some((t) => /^It is under/.test(t.steps[0]!.detail) && t.next === "")).toBe(true);
    expect(before.some((t) => t.next === result.tasks[0]!.nextAction)).toBe(true);
    // Every word is one that is saved.
    for (const t of seen.flatMap((p) => p.tasks)) {
      expect("Open the app now.".startsWith(t.next)).toBe(true);
      // KalNahi adds the step to send the message itself, at the end.
      expect("It is under Orders in the app.".startsWith(t.steps[0]?.detail ?? "")).toBe(true);
    }
  });
});

describe("A plan for one paper", () => {
  const PAPER: ParsedDocumentResult = {
    docType: "bill",
    vendorName: "Apollo",
    referenceId: null,
    amountInr: 18450,
    dueDate: null,
    extractedFields: {},
    redFlags: ["Pack B is billed twice, ₹2,200 too much."],
    plainSummary: "This is a hospital bill.",
    ocrConfidence: 0.9,
    rawTextPreview: "",
  };
  const planFor = (second_matter: number) => {
    judged = { owes_something: 0.9, second_matter };
    return createLiveSarvamAdapters().llm.decomposeTasks({ text: "Is this right?", language: "en", documentContext: PAPER, simplicityPref: 0.42, onProgress: () => undefined });
  };

  it("doesn't wait for a second task that nobody will see", async () => {
    let written = "";
    answers = [
      () =>
        streamed(JSON.stringify(PLAN), {
          size: 40,
          pause: (soFar) => {
            written = soFar;
            return aMoment();
          },
        }),
      () => whole(PLAN),
    ];
    const early = await planFor(0.05);
    expect(written).not.toContain('"Company 2"');
    expect(chats).toHaveLength(1);

    // The same plan as when all of it is read.
    chats = [];
    answers = [() => streamed(JSON.stringify(PLAN), { size: 10_000 })];
    expect(await planFor(0.05)).toEqual(early);
    expect(early.tasks).toHaveLength(1);
  });

  it("is read to its end when the note names another matter, too", async () => {
    answers = [() => streamed(JSON.stringify(PLAN), { size: 40, pause: aMoment })];
    expect((await planFor(0.9)).tasks).toHaveLength(2);
  });
});

describe("A message that 105B forgot", () => {
  const FORGOTTEN = { tasks: [task(1, { draft: null }), task(2)], links: [] };

  it("is written while the rest of the plan is still coming, and only once", async () => {
    let planOver = false;
    let begunBefore: boolean | null = null;
    const message = () => {
      begunBefore = !planOver;
      return streamed(JSON.stringify({ subject: "Refund", body: "Hello Company 1, where is my money?" }), { size: 12, pause: aMoment });
    };
    answers = [
      () =>
        streamed(JSON.stringify(FORGOTTEN), {
          size: 100,
          pause: async (soFar) => {
            await aMoment();
            planOver = soFar.length > JSON.stringify(FORGOTTEN).length - 120;
          },
        }),
      message,
    ];
    const { result, seen } = await plan();
    expect(begunBefore).toBe(true);
    expect(chats).toHaveLength(2);
    expect(result.tasks.map((t) => t.draft?.body)).toEqual(["Hello Company 1, where is my money?", "Hello, please send my ₹1,899 back."]);
    // Its first words are there before the whole message is.
    expect(seen.map((p) => p.tasks[0]?.message ?? "").filter((words) => /^Hello .*[^?]$/.test(words))).not.toEqual([]);
  });

  it("is still written when the plan came too fast for that", async () => {
    answers = [() => streamed(JSON.stringify(FORGOTTEN), { size: 10_000 }), () => whole({ subject: null, body: "Where is my money?" })];
    expect((await plan()).result.tasks[0]!.draft).toEqual({ channel: "email", subject: null, body: "Where is my money?" });
    expect(chats).toHaveLength(2);
  });
});

describe("When only the streaming fails", () => {
  it.each<[string, () => Response]>([
    ["breaks off in the middle", () => streamed(JSON.stringify(PLAN).slice(0, 300), { breaksOff: true })],
    ["is refused", () => new Response("stream is not supported", { status: 400 })],
    ["reports an error", () => new Response('data: {"error":{"message":"overloaded"}}\n\n', { headers: { "Content-Type": "text/event-stream" } })],
    ["isn't one", () => new Response("<html>", { headers: { "Content-Type": "text/html" } })],
  ])("and it %s, the plan comes in one piece as before", async (_name, broken) => {
    answers = [broken, () => whole(PLAN)];
    const { result, seen } = await plan();
    expect(result.tasks).toHaveLength(2);
    expect(chats.map((c) => Boolean(c.stream))).toEqual([true, false]);
    expect(seen.at(-1)!.tasks[1]!.message).toBe("Hello, please send my ₹1,899 back.");
  });

  it("asks once more, in one piece, when the streamed answer can't be used", async () => {
    answers = [() => streamed('{"tasks": [{"title": "Only a title"}]}'), () => whole(PLAN)];
    expect((await plan()).result.tasks).toHaveLength(2);
    expect(chats.map((c) => Boolean(c.stream))).toEqual([true, false]);
  });

  it("doesn't try again when Sarvam says that it is too much, or that the credits are gone", async () => {
    answers = [() => new Response("{}", { status: 429 })];
    await expect(plan()).rejects.toMatchObject({ code: "RATE_LIMITED" });
    expect(chats).toHaveLength(1);
  });
});

describe("Other answers that are shown while they are written", () => {
  it("rewrites a message", async () => {
    answers = [() => streamed(JSON.stringify({ subject: "Refund", body: "Please send ₹2,450 back by Friday." }), { size: 11, pause: aMoment })];
    const seen: string[] = [];
    const { body } = await createLiveSarvamAdapters().llm.generateDraft({
      taskTitle: "Refund",
      category: "refund_dispute",
      vendorName: "Swiggy",
      referenceId: null,
      amountInr: 2450,
      channel: "email",
      language: "en",
      tone: "balanced",
      simplicityPref: 0.4,
      contextSummary: "",
      currentMessage: "₹2,450 bhej do.",
      onProgress: (message) => seen.push(message.body),
    });
    expect(new Set(seen).size).toBeGreaterThan(2);
    for (const words of seen) expect(body.startsWith(words)).toBe(true);
  });

  it("plays the company", async () => {
    answers = [() => streamed("One moment, I am checking.", { size: 5 })];
    const heard: string[] = [];
    const line = await createLiveSarvamAdapters().llm.generateRepTurn({
      taskTitle: "Refund",
      category: "refund_dispute",
      vendorName: "Swiggy",
      amountInr: 2450,
      language: "en",
      turnNumber: 1,
      history: [],
      sessionAffinityId: "call_1",
      onText: (soFar) => heard.push(soFar),
    });
    expect(line).toBe("One moment, I am checking.");
    expect(heard.at(-1)).toBe(line);
    expect(heard.length).toBeGreaterThan(3);
  });
});
