import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { and, asc, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as endCall } from "@/app/api/calls/[id]/end/route";
import { POST as startCall } from "@/app/api/calls/route";
import { POST as intake } from "@/app/api/intake/route";
import { POST as loadSamples } from "@/app/api/session/seed/route";
import { getDb } from "@/db";
import { drafts, memoryCards, tasks, taskSteps } from "@/db/schema";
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
  const res = await loadSamples();
  cookie = decodeURIComponent(res.headers.get("set-cookie")!.split(";")[0]!.split("=")[1]!);
  const sessionId = cookie.split(".")[0]!;
  const [task] = await getDb().select().from(tasks).where(and(eq(tasks.sessionId, sessionId), eq(tasks.vendorName, "Swiggy")));
  return { sessionId, task: task! };
}

const params = <T,>(value: T) => ({ params: Promise.resolve(value) });
const stepsOf = (taskId: string) => getDb().select().from(taskSteps).where(eq(taskSteps.taskId, taskId)).orderBy(asc(taskSteps.stepOrder));
const memoryOf = async (taskId: string) => (await getDb().select().from(memoryCards).where(eq(memoryCards.taskId, taskId)))[0]!;

describe("Ending a call", () => {
  it("takes the next step from the plan, since a model would invent one", async () => {
    const { task } = await visit();
    const { callId } = (await (await startCall(json("POST", { taskId: task.id, language: "en" }))).json()) as { callId: string };
    const res = await endCall(json("POST"), params({ id: callId }));
    expect(res.status).toBe(200);
    const next = (await stepsOf(task.id)).find((s) => s.isCompleted === 0)!.title;
    expect(await res.json()).toMatchObject({ nextAction: next });
    expect((await memoryOf(task.id)).nextAction).toBe(next);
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
