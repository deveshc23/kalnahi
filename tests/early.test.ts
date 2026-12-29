import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { request } from "@/lib/api";
import { ASK_EARLY } from "@/lib/early";

/** The start page asks for the tasks before its code is there. Every request without a cookie starts a visit, so there must only be one. */

let asked: string[] = [];
let answer: (url: string) => Promise<Response>;
const open = (pathname: string) => vi.stubGlobal("window", { location: { pathname } });
/** What the browser does with the line at the top of the page. */
const runLine = () => new Function("window", "location", "fetch", ASK_EARLY)(window, window.location, fetch) as void;

beforeEach(() => {
  asked = [];
  answer = async (url) => Response.json({ from: url, number: asked.length });
  vi.stubGlobal("fetch", (url: string) => {
    asked.push(url);
    return answer(url);
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("The tasks on the start page", () => {
  it("are asked for once, and the page takes that answer", async () => {
    open("/");
    runLine();
    expect(asked).toEqual(["/api/workspace"]);
    expect(await request("/api/workspace")).toEqual({ from: "/api/workspace", number: 1 });
    expect(asked).toHaveLength(1);
    // Whatever is asked for later is new.
    expect(await request("/api/workspace")).toMatchObject({ number: 2 });
  });

  it("are asked for again if that request didn't get through", async () => {
    open("/");
    answer = async () => {
      if (asked.length === 1) throw new TypeError("Failed to fetch");
      return Response.json({ number: asked.length });
    };
    runLine();
    expect(await request("/api/workspace")).toEqual({ number: 2 });
  });

  it("aren't asked for on other pages, or once the page has asked for itself", async () => {
    open("/tasks/tsk_1");
    runLine();
    expect(asked).toEqual([]);

    open("/");
    await request("/api/workspace");
    runLine();
    expect(asked).toHaveLength(1);
  });

  it("don't get in the way of other requests", async () => {
    open("/");
    runLine();
    await request("/api/health");
    await request("/api/workspace", { method: "POST" });
    expect(asked).toEqual(["/api/workspace", "/api/health", "/api/workspace"]);
    expect(await request("/api/workspace")).toMatchObject({ number: 1 });
  });
});
