"use client";

/** What went wrong, in words the person can act on. */
export class RequestError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** Calls a KalNahi route and returns its JSON, or throws the route's own explanation. */
export async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { cache: "no-store", ...init });
  } catch {
    throw new RequestError("KalNahi can't reach the server. Check your connection and try again.", 0);
  }
  const body = (await res.json().catch(() => null)) as (T & { error?: { message?: string } }) | null;
  if (!res.ok || body === null) {
    // The host can refuse a large request itself, before a route gets to explain it.
    const fallback = res.status === 413 ? "That's too large to send. Try a smaller file or a shorter voice note." : "That didn't work. Try again.";
    throw new RequestError(body?.error?.message ?? fallback, res.status);
  }
  return body;
}

export function postJson<T>(url: string, body: unknown, method: "POST" | "PATCH" = "POST"): Promise<T> {
  return request<T>(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}
