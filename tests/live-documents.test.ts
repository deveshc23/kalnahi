import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLiveSarvamAdapters } from "@/services/sarvam/live";

/** Reading a bill. The Document AI answer has the shape of a real one, with a second page added. */

const block = (reading_order: number, layout_tag: string, text: string) => ({
  block_id: `b${reading_order}`,
  text,
  layout_tag,
  reading_order,
  coordinates: { x1: 0, y1: 0, x2: 1, y2: 1 },
  bbox_norm: [0, 0, 1, 1],
});

const RESULTS = {
  job_id: "job-1",
  type: "digitise",
  status: "completed",
  usage: { pages_total: 2, pages_processed: 2, pages_succeeded: 2, pages_failed: 0 },
  documents: [
    {
      filename: "bill.pdf",
      page_count: 2,
      status: "completed",
      pages: [
        {
          page_num: 1,
          status: "completed",
          blocks: [
            block(2, "table", "<table>\n<tbody>\n<tr>\n<td>4</td>\n<td>CBC &amp; Pack B</td>\n<td>2,200.00</td>\n</tr>\n<tr>\n<td>9</td>\n<td>CBC &amp; Pack B</td>\n<td>2,200.00</td>\n</tr>\n</tbody>\n</table>"),
            block(1, "section-title", "APOLLO MULTISPECIALITY HOSPITAL"),
          ],
        },
        { page_num: 2, status: "completed", blocks: [block(1, "paragraph", "Total Payable: ₹18,450.00")] },
      ],
    },
  ],
};

const FACTS = {
  docType: "medical",
  vendorName: "Apollo",
  referenceId: "INV-AP-88214",
  amountInr: 18450,
  dueDate: "2026-12-27T23:59:59Z",
  extractedFields: { "Total to pay": "₹18,450", "Units used": 412, services: [{ description: "Pack B", amount: 2200 }], notes: null },
  redFlags: ["Pack B is charged twice.", { flag: "odd" }, ""],
  plainSummary: "The bill is ₹18,450. One pack is charged twice.",
  ocrConfidence: 0.92,
};

let results: unknown;
let states: string[];
let chats: Array<{ messages: Array<{ role: string; content: string }> }>;
let facts: unknown;
let checks: number;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("SARVAM_API_KEY", "test-key");
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  results = RESULTS;
  states = ["pending", "completed"];
  chats = [];
  facts = FACTS;
  checks = 0;
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url.endsWith("/job/parse")) return json({ job_id: "job-1", status: "pending" });
    if (url.endsWith("/status")) {
      checks += 1;
      return json({ job_id: "job-1", status: states[Math.min(checks, states.length) - 1] });
    }
    if (url.endsWith("/results")) return json(results);
    chats.push(JSON.parse(String(init.body)));
    return json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(facts) } }] });
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Reads one bill while the clock runs ahead, so the pauses between status checks cost no real time. */
async function readBill() {
  const reading = createLiveSarvamAdapters()
    .documentAi.parseAndExtract({ buffer: Buffer.from("%PDF"), fileName: "bill.pdf", mimeType: "application/pdf", language: "hinglish" })
    .then((value) => ({ value, error: null }))
    .catch((error: unknown) => ({ value: null, error }));
  await vi.advanceTimersByTimeAsync(60_000);
  return reading;
}

describe("Reading a bill with Document AI", () => {
  it("gives 105B the text of every page, in reading order", async () => {
    await readBill();
    const text = chats[0]?.messages.at(-1)?.content ?? "";
    const order = ["APOLLO MULTISPECIALITY HOSPITAL", "4 | CBC & Pack B | 2,200.00", "9 | CBC & Pack B | 2,200.00", "Total Payable: ₹18,450.00"].map((t) => text.indexOf(t));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(text).not.toMatch(/<t[dr]/);
  });

  it("returns what the bill says", async () => {
    const { value } = await readBill();
    expect(value).toMatchObject({ docType: "medical", vendorName: "Apollo", amountInr: 18450, plainSummary: FACTS.plainSummary });
    expect(value?.dueDate).toMatch(/^2026-12-27/);
  });

  it("asks for the last day to act, because the day of a cancelled flight once became the deadline", async () => {
    await readBill();
    expect(chats[0]?.messages[0]?.content).toMatch(/dueDate: the last day to pay, reply or claim/);
  });

  it("has 105B write down what an offer costs before the summary, which once urged a voucher that waives the refund", async () => {
    await readBill();
    const prompt = chats[0]?.messages[0]?.content ?? "";
    expect(prompt).toMatch(/lostByAgreeing: what the person gives up by accepting/);
    expect(prompt.indexOf('"lostByAgreeing"')).toBeLessThan(prompt.indexOf('"plainSummary"'));
  });

  it("keeps only facts and warnings that the page can show as text", async () => {
    const { value } = await readBill();
    expect(value?.extractedFields).toEqual({ "Total to pay": "₹18,450", "Units used": "412" });
    expect(value?.redFlags).toEqual(["Pack B is charged twice."]);
  });

  it("says so when no text comes back, and doesn't let 105B guess", async () => {
    results = { ...RESULTS, documents: [{ pages: [{ page_num: 1, blocks: [block(1, "figure", "  ")] }] }] };
    const { error } = await readBill();
    expect(error).toMatchObject({ code: "UNREADABLE_DOCUMENT", status: 422, message: expect.stringMatching(/couldn't find any text.*remove it and type what it says/i) });
    expect(chats).toHaveLength(0);
  });

  it("reads what it can when only some pages worked", async () => {
    states = ["partially_completed"];
    expect((await readBill()).value?.vendorName).toBe("Apollo");
  });

  it("stops at once when Sarvam turns the file down", async () => {
    states = ["rejected"];
    const { error } = await readBill();
    expect(error).toMatchObject({ code: "UNREADABLE_DOCUMENT", message: expect.stringMatching(/couldn't open this file/i) });
    expect(checks).toBe(1);
  });

  it("says when reading takes too long", async () => {
    states = ["running"];
    expect((await readBill()).error).toMatchObject({ code: "SARVAM_UPSTREAM_ERROR", retryable: true, message: expect.stringMatching(/taking too long/i) });
  });

  it("says so when 105B can't make sense of the text", async () => {
    facts = { ...FACTS, plainSummary: "" };
    expect((await readBill()).error).toMatchObject({ code: "SARVAM_UPSTREAM_ERROR", message: expect.stringMatching(/couldn't make sense of it/i) });
    expect(chats).toHaveLength(2);
  });
});
