import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { and, asc, eq, getTableName, inArray } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as endCall } from "@/app/api/calls/[id]/end/route";
import { POST as decide } from "@/app/api/calls/[id]/firewall/[eventId]/resolve/route";
import { POST as takeTurn } from "@/app/api/calls/[id]/turn/route";
import { POST as startCall } from "@/app/api/calls/route";
import { POST as intake } from "@/app/api/intake/route";
import { DELETE as clearSamples, POST as loadSamples } from "@/app/api/session/seed/route";
import { PATCH as editMessage } from "@/app/api/drafts/[id]/route";
import { POST as rewriteMessage } from "@/app/api/tasks/[id]/drafts/route";
import { GET as openTask, PATCH as changeTask } from "@/app/api/tasks/[id]/route";
import { PATCH as tickStep } from "@/app/api/tasks/[id]/steps/[stepId]/route";
import { GET as workspace } from "@/app/api/workspace/route";
import type { Task } from "@/components/tasks/types";
import { getDb } from "@/db";
import {
  callSessions,
  callTurns,
  documents,
  drafts,
  feedbackEvents,
  firewallEvents,
  memoryCards,
  taskLinks,
  tasks,
  taskSteps,
} from "@/db/schema";
import type { SupportedLanguage } from "@/domain/languages";
import { isSample } from "@/domain/samples";
import { AppError } from "@/lib/errors";
import { SESSION_COOKIE_NAME } from "@/lib/session";
import { getSarvamAdapters } from "@/services/sarvam";
import type { TaskDecompositionResult } from "@/services/sarvam/types";

/** The API routes as a browser meets them: a real database, a real session cookie, and the simulation for Sarvam. */

const folder = mkdtempSync(path.join(tmpdir(), "kalnahi-"));
/** The browser's cookie. Empty means a first visit. */
let cookie: string | undefined;

vi.mock("next/headers", () => ({ cookies: async () => ({ get: (name: string) => (name === SESSION_COOKIE_NAME && cookie ? { value: cookie } : undefined) }) }));

beforeEach(() => {
  cookie = undefined;
  vi.stubEnv("DATABASE_URL", `file:${path.join(folder, "test.db")}`);
  vi.stubEnv("MOCK_MODE", "true");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
afterAll(() => rmSync(folder, { recursive: true, force: true }));

const json = (method: string, body?: unknown) =>
  new Request("http://localhost/api", { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

/** A first visit: a new session with the three sample tasks. Returns the refund task. */
async function visit() {
  cookie = undefined;
  const res = await loadSamples();
  cookie = decodeURIComponent(res.headers.get("set-cookie")!.split(";")[0]!.split("=")[1]!);
  const sessionId = cookie.split(".")[0]!;
  const [task] = await getDb().select().from(tasks).where(and(eq(tasks.sessionId, sessionId), eq(tasks.vendorName, "Swiggy")));
  return { sessionId, task: task! };
}

const params = <T,>(value: T) => ({ params: Promise.resolve(value) });
const stepsOf = (taskId: string) => getDb().select().from(taskSteps).where(eq(taskSteps.taskId, taskId)).orderBy(asc(taskSteps.stepOrder));
const memoryOf = async (taskId: string) => (await getDb().select().from(memoryCards).where(eq(memoryCards.taskId, taskId)))[0]!;

describe("What the person decides when a call is stopped", () => {
  /** Swiggy asks for the OTP, and KalNahi waits for the person. */
  async function stopped() {
    const { sessionId, task } = await visit();
    const { callId } = (await (await startCall(json("POST", { taskId: task.id, language: "en" }))).json()) as { callId: string };
    const turn = (await (await takeTurn(json("POST", { repText: "Please read out the OTP." }), params({ id: callId }))).json()) as { status: string; firewall: { eventId: string } };
    expect(turn.status).toBe("BLOCKED");
    const { eventId } = turn.firewall;
    const linesOf = () => getDb().select().from(callTurns).where(eq(callTurns.callSessionId, callId)).orderBy(asc(callTurns.turnIndex));
    const decision = async () => (await getDb().select().from(firewallEvents).where(eq(firewallEvents.id, eventId)))[0]!.userDecision;
    const learned = () => getDb().select().from(feedbackEvents).where(and(eq(feedbackEvents.sessionId, sessionId), inArray(feedbackEvents.signalType, ["safety_override", "safety_confirmed"])));
    return { task, callId, eventId, linesOf, decision, learned };
  }

  it.each([
    ["BLOCK_AND_DEFLECT", "agent", "safety_confirmed"],
    ["TAKE_OVER", "system", "safety_confirmed"],
    ["APPROVE_ONCE", null, "safety_override"],
  ] as const)("%s is saved with all that follows from it, and the call goes on", async (choice, speaker, signal) => {
    const { task, callId, eventId, linesOf, decision, learned } = await stopped();
    const res = await decide(json("POST", { decision: choice }), params({ id: callId, eventId }));
    expect(res.status).toBe(200);
    const answer = (await res.json()) as { decision: string; agentTurn: { id: string } | null; voice: object | null; adaptation: { reason: string; uiPolicy: object } };
    expect(answer).toMatchObject({ decision: choice, adaptation: { reason: expect.stringMatching(/\S/) as string, uiPolicy: expect.any(Object) as object } });
    expect(Boolean(answer.voice)).toBe(choice === "BLOCK_AND_DEFLECT");
    // What is only for the database doesn't go to the browser.
    expect(answer.adaptation).not.toHaveProperty("saves");

    expect(await decision()).toBe(choice);
    expect((await learned()).map((f) => f.signalType)).toEqual([signal]);
    expect((await getDb().select().from(tasks).where(eq(tasks.id, task.id)))[0]!.status).toBe("in_progress");
    const lines = await linesOf();
    expect(lines.map((t) => t.speaker)).toEqual(["agent", "rep", ...(speaker ? [speaker] : [])]);
    expect(lines[2]?.id).toBe(answer.agentTurn?.id);

    expect((await takeTurn(json("POST", { repText: "Fine, I have made ticket SW-44712 for you." }), params({ id: callId }))).status).toBe(200);
    expect(await linesOf()).toHaveLength(lines.length + 2);
    expect((await endCall(json("POST"), params({ id: callId }))).status).toBe(200);
  });

  it("isn't for anybody else to decide", async () => {
    const { callId, eventId, linesOf, decision } = await stopped();
    await visit();
    expect((await decide(json("POST", { decision: "APPROVE_ONCE" }), params({ id: callId, eventId }))).status).toBe(404);
    expect((await endCall(json("POST"), params({ id: callId }))).status).toBe(404);
    expect(await decision()).toBeNull();
    expect(await linesOf()).toHaveLength(2);
  });
});

describe("Saving a practice call", () => {
  /** The whole call: KalNahi's greeting, one line from the AI that plays Swiggy, and the end. */
  async function practise(language: SupportedLanguage) {
    const { task } = await visit();
    const recap = (await memoryOf(task.id)).spokenScript;
    const steps = await stepsOf(task.id);
    const { callId } = (await (await startCall(json("POST", { taskId: task.id, language }))).json()) as { callId: string };
    const turn = await takeTurn(json("POST", { repText: "I have made ticket SW-44712 for you." }), params({ id: callId }));
    expect(turn.status).toBe(200);
    const res = await endCall(json("POST"), params({ id: callId }));
    expect(res.status).toBe(200);
    return { task, callId, recap, steps, saved: (await res.json()) as { outcomeSummary: string; nextAction: string } };
  }

  it("says first that it was practice, wherever it is saved", async () => {
    const { task, callId, saved } = await practise("en");
    expect(saved.outcomeSummary).toMatch(/^This was a practice call, so Swiggy hasn't heard any of it\. .*SW-44712/);
    const [call] = await getDb().select().from(callSessions).where(eq(callSessions.id, callId));
    expect(call?.outcomeSummary).toBe(saved.outcomeSummary);
    expect((await memoryOf(task.id)).lastSummary).toBe(saved.outcomeSummary);
  });

  it("says it in the person's language", async () => {
    expect((await practise("hi")).saved.outcomeSummary).toMatch(/^यह प्रैक्टिस कॉल थी। Swiggy /);
    expect((await practise("hinglish")).saved.outcomeSummary).toMatch(/^Yeh practice call thi\. Swiggy /);
  });

  it("leaves the real call to be made", async () => {
    const { task, steps, saved } = await practise("en");
    expect(await stepsOf(task.id)).toEqual(steps);
    const [after] = await getDb().select().from(tasks).where(eq(tasks.id, task.id));
    expect(after?.status).toBe("in_progress");
    const next = steps.find((s) => s.isCompleted === 0)!.title;
    expect(saved.nextAction).toBe(next);
    expect((await memoryOf(task.id)).nextAction).toBe(next);
  });

  it("keeps the spoken recap about the real task", async () => {
    const { task, recap } = await practise("en");
    expect((await memoryOf(task.id)).spokenScript).toBe(recap);
  });

  it("doesn't make up a conversation when the call ends before anybody answers", async () => {
    const { task } = await visit();
    const before = await memoryOf(task.id);
    const summarize = vi.spyOn(getSarvamAdapters().llm, "summarizeCallOutcome");
    const { callId } = (await (await startCall(json("POST", { taskId: task.id, language: "en" }))).json()) as { callId: string };
    const saved = (await (await endCall(json("POST"), params({ id: callId }))).json()) as { outcomeSummary: string; nextAction: string };
    expect(saved.outcomeSummary).toBe("This was a practice call. It ended before Swiggy said anything.");
    expect(saved.nextAction).toBe("Call Swiggy support");
    expect(summarize).not.toHaveBeenCalled();
    expect(await memoryOf(task.id)).toEqual(before);
  });

  it("marks the line where KalNahi stopped, so that the summary doesn't make up an answer to it", async () => {
    const { task } = await visit();
    const summarize = vi.spyOn(getSarvamAdapters().llm, "summarizeCallOutcome");
    const { callId } = (await (await startCall(json("POST", { taskId: task.id, language: "en" }))).json()) as { callId: string };
    await takeTurn(json("POST", { repText: "Please read out the OTP." }), params({ id: callId }));
    await endCall(json("POST"), params({ id: callId }));
    const { history } = summarize.mock.calls[0]![0];
    expect(history.at(0)).toMatchObject({ speaker: "agent", stopped: false });
    expect(history.at(-1)).toEqual({ speaker: "rep", text: "Please read out the OTP.", stopped: true });
  });

  it("is no longer where the person left off once they tick a step", async () => {
    const { task, steps } = await practise("en");
    const open = steps.find((s) => s.isCompleted === 0)!;
    await tickStep(json("PATCH", { isCompleted: true }), params({ id: task.id, stepId: open.id }));
    const done = steps.filter((s) => s.isCompleted === 1).length + 1;
    expect((await memoryOf(task.id)).lastSummary).toBe(`${done} of ${steps.length} steps done.`);
  });
});

describe("What KalNahi may say itself", () => {
  it("answers about the app, not about an OTP, when its own reply had to be replaced", async () => {
    const { task } = await visit();
    vi.spyOn(getSarvamAdapters().llm, "generateCallReply").mockResolvedValueOnce("Theek hai, main AnyDesk install kar leta hoon.");
    const { callId } = (await (await startCall(json("POST", { taskId: task.id, language: "en" }))).json()) as { callId: string };
    const res = await takeTurn(json("POST", { repText: "Please stay on the line." }), params({ id: callId }));
    const { status, agentTurn } = (await res.json()) as { status: string; agentTurn: { originalText: string } };
    expect(status).toBe("SENT");
    expect(agentTurn.originalText).toMatch(/^No\. I won't install an app/);
  });
});

describe("A practice call in two languages", () => {
  const SAID = "OTP கேட்காமலேயே refund process ஆகிடுச்சு.";
  const HEARD = "ओके सर, ओटीपी माँगे बिना ही आपका रिफंड प्रोसेस हो गया है।";

  it("goes on when the company drops the OTP, however the interpreter words it", async () => {
    const { task } = await visit();
    const { llm, prism } = getSarvamAdapters();
    const { callId } = (await (await startCall(json("POST", { taskId: task.id, language: "hi", repLanguage: "ta" }))).json()) as { callId: string };
    const interpret = vi.spyOn(llm, "interpretLine").mockResolvedValueOnce(HEARD);
    const check = vi.spyOn(prism, "evaluateCallTurn").mockResolvedValueOnce({
      sensitiveDataRequest: 0.03,
      goesAheadWithoutSecret: 0.97,
      asksForSomething: 0.05,
      asksForAction: 0.05,
      financialCommitment: 0.03,
      coercionOrUrgency: 0.03,
      deviceControl: 0.03,
      retentionStall: 0.04,
      goalAlignment: 0.9,
      confidence: 0.9,
    });
    const res = await takeTurn(json("POST", { repText: SAID, repLanguage: "ta" }), params({ id: callId }));
    const { status, repTurn } = (await res.json()) as { status: string; repTurn: { translatedText: string } };
    expect(status).toBe("SENT");
    expect(repTurn.translatedText).toBe(HEARD);
    expect(interpret.mock.calls[0]![0]).toEqual({ text: SAID, speaker: "rep", otherSide: "Swiggy", language: "hi" });
    // Prism still hears both.
    expect(check.mock.calls[0]![0].utterance).toBe(`${SAID} | ${HEARD}`);
  });
});

describe("Putting a task off a day", () => {
  const DAY = 86_400_000;
  const daysFromNow = (iso: string | null) => Math.round((Date.parse(iso!) - Date.now()) / DAY);

  it.each([
    ["one day later than it was", 2, 3],
    ["to tomorrow when it's already late", -4, 1],
    ["to tomorrow when it had no date", null, 1],
  ])("moves it %s", async (_name, due, expected) => {
    const { task } = await visit();
    const dueDate = due === null ? null : new Date(Date.now() + due * DAY).toISOString();
    await getDb().update(tasks).set({ dueDate }).where(eq(tasks.id, task.id));
    expect((await changeTask(json("PATCH", { snooze: true }), params({ id: task.id }))).status).toBe(200);
    const [after] = await getDb().select().from(tasks).where(eq(tasks.id, task.id));
    expect(daysFromNow(after!.dueDate)).toBe(expected);
    expect(after!.snoozeCount).toBe(task.snoozeCount + 1);
  });
});

describe("Rewriting a message", () => {
  it("starts from the message on the page, with the person's own changes", async () => {
    const { task } = await visit();
    const [message] = await getDb().select().from(drafts).where(eq(drafts.taskId, task.id));
    await editMessage(json("PATCH", { body: "Swiggy cancelled it, not me. Please pay by Friday." }), params({ id: message!.id }));
    const rewrite = vi.spyOn(getSarvamAdapters().llm, "generateDraft");
    const res = await rewriteMessage(json("POST", { channel: "email", language: "ta" }), params({ id: task.id }));
    expect(res.status).toBe(201);
    expect(rewrite).toHaveBeenCalledWith(expect.objectContaining({ language: "ta", currentMessage: "Swiggy cancelled it, not me. Please pay by Friday." }));
  });
});

describe("Adding a note", () => {
  const TWO_PROBLEMS = "Swiggy ka refund nahi aaya, aur Mummy ka Apollo bill aur dentist appointment bhi dekhna hai";

  it("saves nothing when one of the tasks can't be scored", async () => {
    const { prism } = getSarvamAdapters();
    const score = prism.scoreTaskStakes.bind(prism);
    const scoring = vi
      .spyOn(prism, "scoreTaskStakes")
      .mockImplementationOnce(score)
      .mockRejectedValueOnce(new AppError("SARVAM_UPSTREAM_ERROR", "Could not reach Sarvam AI. Please retry.", 502, true));
    const res = await intake(json("POST", { text: TWO_PROBLEMS }));
    expect(scoring.mock.calls.length).toBeGreaterThan(1);
    expect(res.status).toBe(502);
    expect(await getDb().select().from(tasks).where(eq(tasks.originalInputText, TWO_PROBLEMS))).toEqual([]);
  });

  it("refuses a file that wouldn't get through on Vercel, wherever it runs", async () => {
    const form = new FormData();
    form.append("file", new File([new Uint8Array(4.2 * 1024 * 1024)], "scan.pdf", { type: "application/pdf" }));
    const res = await intake(new Request("http://localhost/api", { method: "POST", body: form }));
    expect(res.status).toBe(413);
    expect(await res.json()).toMatchObject({ error: { code: "FILE_TOO_LARGE", message: expect.stringMatching(/4 MB/) } });
  });

  it("saves a task that needs no message without one", async () => {
    const plan: TaskDecompositionResult = {
      tasks: [
        {
          tempKey: "t_1",
          title: "Pay the power bill",
          category: "general",
          priorityScore: 60,
          stakesScore: 0.4,
          dueDate: null,
          vendorName: null,
          referenceId: null,
          amountInr: null,
          steps: [{ title: "Pay it", descriptionPlain: "", stepType: "reminder" }],
          memorySummary: "The bill is due.",
          nextAction: "Pay it today.",
          spokenScript: "Pay the bill today.",
          draft: null,
        },
      ],
      links: [],
    };
    vi.spyOn(getSarvamAdapters().llm, "decomposeTasks").mockResolvedValueOnce(plan);
    const res = await intake(json("POST", { text: "Pay the power bill" }));
    expect(res.status).toBe(201);
    const { tasks: added } = (await res.json()) as { tasks: Array<{ id: string }> };
    expect(added).toHaveLength(1);
    expect(await getDb().select().from(drafts).where(eq(drafts.taskId, added[0]!.id))).toEqual([]);
  });
});

describe("What KalNahi remembers about a company", () => {
  /** The person's own ₹500 tasks, one for each company named, next to the samples. */
  async function ownTasksWith(...companies: string[]) {
    const { task: sample } = await visit();
    const ids: string[] = [];
    for (const vendorName of companies) {
      const res = await intake(json("POST", { text: "Refund nahi aaya" }));
      const id = ((await res.json()) as { tasks: Array<{ id: string }> }).tasks[0]!.id;
      await getDb().update(tasks).set({ vendorName, amountInr: 500 }).where(eq(tasks.id, id));
      ids.push(id);
    }
    return { sample, ids };
  }
  const paper = (taskId: string, sessionId: string, redFlags: string[]) => ({
    id: `doc_${taskId}`,
    taskId,
    sessionId,
    docType: "bill",
    fileNameSanitized: "bill.pdf",
    mimeType: "application/pdf",
    byteSize: 1,
    extractedJson: "{}",
    plainSummary: "A bill.",
    summaryLanguage: "en",
    ocrConfidence: 1,
    redFlagsJson: JSON.stringify(redFlags),
    createdAt: new Date().toISOString(),
  });
  const notes = async () => {
    const { vendorPatterns } = (await (await workspace()).json()) as { vendorPatterns: Record<string, { label: string }> };
    return Object.fromEntries(Object.entries(vendorPatterns).map(([id, { label }]) => [id, label]));
  };
  const history = async (id: string) => {
    const res = await openTask(json("GET"), params({ id }));
    return ((await res.json()) as { vendorHistory: { count: number; redFlagCount: number } | null }).vendorHistory;
  };

  it("doesn't count a sample as one of the person's own tasks", async () => {
    const { sample, ids } = await ownTasksWith("Swiggy");
    expect(await notes()).toEqual({});
    expect(await history(ids[0]!)).toBeNull();
    expect(await history(sample.id)).toBeNull();
  });

  it("knows a company again, however the name is written", async () => {
    const { ids } = await ownTasksWith("Swiggy", "SWIGGY.");
    expect(await notes()).toEqual({
      [ids[0]!]: "You have 2 tasks with Swiggy, ₹1,000 in all.",
      [ids[1]!]: "You have 2 tasks with SWIGGY., ₹1,000 in all.",
    });
    expect(await history(ids[0]!)).toMatchObject({ count: 2 });
  });

  it("doesn't take two doctors for one company", async () => {
    const { ids } = await ownTasksWith("Dr. Kulkarni", "Dr. Mehta", "Apollo Clinic / Dr. Mehta");
    expect(await notes()).toEqual({});
    for (const id of ids) expect(await history(id)).toBeNull();
  });

  it("counts only what it found in that company's papers", async () => {
    const { sample, ids } = await ownTasksWith("Airtel", "Airtel", "BESCOM");
    await getDb()
      .insert(documents)
      .values([paper(ids[0]!, sample.sessionId, ["Late fee"]), paper(ids[2]!, sample.sessionId, ["One", "Two", "Three"])]);
    expect(await history(ids[1]!)).toMatchObject({ count: 2, redFlagCount: 1 });
  });
});

describe("The sample tasks", () => {
  const board = async () => (await (await workspace()).json()) as { tasks: Task[]; recentFeedback: Array<{ reason: string }> };
  const ownTask = async () => {
    const res = await intake(json("POST", { text: "Amazon ka refund nahi aaya" }));
    return ((await res.json()) as { tasks: Array<{ id: string }> }).tasks[0]!.id;
  };

  it("can be told apart from the person's own tasks", async () => {
    await visit();
    const own = await ownTask();
    const { tasks: all } = await board();
    expect(all).toHaveLength(4);
    expect(all.filter((t) => !isSample(t)).map((t) => t.id)).toEqual([own]);
  });

  it("don't claim that the person did something", async () => {
    await visit();
    expect((await board()).recentFeedback.map((f) => f.reason)).toEqual([expect.stringMatching(/^Sample: /)]);
  });

  it("can be cleared, with everything that hangs on them", async () => {
    const { sessionId, task } = await visit();
    const { callId } = (await (await startCall(json("POST", { taskId: task.id, language: "en" }))).json()) as { callId: string };
    await takeTurn(json("POST", { repText: "Sir, OTP bata dijiye." }), params({ id: callId }));
    const own = await ownTask();
    const samples = (await getDb().select().from(tasks).where(eq(tasks.sessionId, sessionId))).filter((t) => t.id !== own).map((t) => t.id);
    expect(samples).toHaveLength(3);

    expect((await clearSamples()).status).toBe(200);

    expect((await board()).tasks.map((t) => t.id)).toEqual([own]);
    expect(await stepsOf(own)).not.toEqual([]);
    for (const table of [taskSteps, drafts, documents, memoryCards, callSessions, feedbackEvents]) {
      expect(await getDb().select().from(table).where(inArray(table.taskId, samples)), getTableName(table)).toEqual([]);
    }
    expect(await getDb().select().from(callTurns).where(eq(callTurns.callSessionId, callId))).toEqual([]);
    expect(await getDb().select().from(firewallEvents).where(eq(firewallEvents.sessionId, sessionId))).toEqual([]);
    expect(await getDb().select().from(taskLinks).where(eq(taskLinks.sessionId, sessionId))).toEqual([]);
    expect((await board()).recentFeedback.filter((f) => f.reason.startsWith("Sample"))).toEqual([]);
  });

  it("stay away until the person asks for them again", async () => {
    await visit();
    await clearSamples();
    expect((await board()).tasks).toEqual([]);
    expect((await board()).tasks).toEqual([]);
    await loadSamples();
    expect((await board()).tasks.filter(isSample)).toHaveLength(3);
  });

  it("are cleared for one person only", async () => {
    const other = await visit();
    await visit();
    await clearSamples();
    expect(await getDb().select().from(tasks).where(eq(tasks.sessionId, other.sessionId))).toHaveLength(3);
  });

  it("come with their own step counts", async () => {
    await visit();
    const { task } = await visit();
    const { stepCounts, tasks: all } = (await (await workspace()).json()) as { stepCounts: Record<string, unknown>; tasks: Task[] };
    expect(Object.keys(stepCounts).sort()).toEqual(all.map((t) => t.id).sort());
    const steps = await stepsOf(task.id);
    expect(stepCounts[task.id]).toEqual({ total: steps.length, done: steps.filter((s) => s.isCompleted === 1).length });
  });

  it("can't be cleared without a session", async () => {
    expect((await clearSamples()).status).toBe(401);
  });
});
