import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { and, asc, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as endCall } from "@/app/api/calls/[id]/end/route";
import { POST as takeTurn } from "@/app/api/calls/[id]/turn/route";
import { POST as startCall } from "@/app/api/calls/route";
import { POST as intake } from "@/app/api/intake/route";
import { POST as loadSamples } from "@/app/api/session/seed/route";
import { PATCH as tickStep } from "@/app/api/tasks/[id]/steps/[stepId]/route";
import { getDb } from "@/db";
import { callSessions, drafts, memoryCards, tasks, taskSteps } from "@/db/schema";
import type { SupportedLanguage } from "@/domain/languages";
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
    expect(saved.outcomeSummary).toMatch(/^Practice call, so Swiggy hasn't heard this\. .*SW-44712/);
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

  it("is no longer where the person left off once they tick a step", async () => {
    const { task, steps } = await practise("en");
    const open = steps.find((s) => s.isCompleted === 0)!;
    await tickStep(json("PATCH", { isCompleted: true }), params({ id: task.id, stepId: open.id }));
    const done = steps.filter((s) => s.isCompleted === 1).length + 1;
    expect((await memoryOf(task.id)).lastSummary).toBe(`${done} of ${steps.length} steps done.`);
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
