"use client";

import { askedEarly } from "./early";
import type { ProblemEvent } from "./eventStream";
import { readEvents } from "./events";

/** What went wrong, in words the person can act on. */
export class RequestError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const DIDNT_WORK = "That didn't work. Try again.";

/** Calls a KalNahi route and lets `read` take its answer, or throws the route's own explanation. */
async function call<T>(url: string, init: RequestInit | undefined, read: (res: Response) => Promise<T | null>): Promise<T> {
  const ask = () => fetch(url, { cache: "no-store", ...init });
  let res: Response;
  try {
    res = await (askedEarly(url, init)?.catch(ask) ?? ask());
  } catch {
    throw new RequestError("KalNahi can't reach the server. Check your connection and try again.", 0);
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    // The host can refuse a large request itself, before a route gets to explain it.
    const fallback = res.status === 413 ? "That's too large to send. Try a smaller file or a shorter voice note." : DIDNT_WORK;
    throw new RequestError(body?.error?.message ?? fallback, res.status);
  }
  // The connection can break before all of it is here.
  const answer = await read(res).catch(() => null);
  if (answer === null) throw new RequestError(DIDNT_WORK, res.status);
  return answer;
}

/** Calls a KalNahi route and returns its JSON. */
export const request = <T>(url: string, init?: RequestInit) => call(url, init, (res) => res.json() as Promise<T>);

/** Calls a KalNahi route that answers with a recording. */
export const requestSound = (url: string, init?: RequestInit) => call(url, init, (res) => res.blob());

/**
 * Calls a KalNahi route that answers while it is still working, and hands every event to `onEvent`. Gives back the last
 * one, which is `done`. What goes wrong on the way is thrown, as for any other request.
 */
export async function requestEvents<E extends { type: string }>(
  url: string,
  init: RequestInit,
  onEvent: (event: Exclude<E, ProblemEvent | { type: "done" }>) => void
): Promise<Extract<E, { type: "done" }>> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "text/event-stream");
  let problem: RequestError | null = null;
  const done = await call(url, { ...init, headers }, async (res) => {
    for await (const data of readEvents(res.body!)) {
      const event = JSON.parse(data) as E | ProblemEvent;
      if (event.type === "problem") {
        const { error, status } = event as ProblemEvent;
        problem = new RequestError(error.message, status);
        return null;
      }
      if (event.type === "done") return event as Extract<E, { type: "done" }>;
      onEvent(event as Exclude<E, ProblemEvent | { type: "done" }>);
    }
    return null;
  }).catch((err: unknown) => {
    throw problem ?? err;
  });
  return done;
}

export function postJson<T>(url: string, body: unknown, method: "POST" | "PATCH" = "POST"): Promise<T> {
  return request<T>(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}
