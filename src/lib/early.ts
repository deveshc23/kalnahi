/**
 * The start page needs the tasks first, and could only ask for them once all of its code was there. So a line at the top
 * of the page asks at once, and the first `request` for them takes that answer. Only that one: without a cookie, every
 * request starts a visit of its own.
 */
const URL = "/api/workspace";

declare global {
  interface Window {
    /** Null once the page has asked for itself. */
    askedEarly?: Promise<Response> | null;
  }
}

/** For an async module: an ordinary script waits for the styles. It runs on its own, so it can't use anything from here. */
export const ASK_EARLY = `if(location.pathname==="/"&&window.askedEarly===undefined){window.askedEarly=fetch("${URL}",{cache:"no-store"});window.askedEarly.catch(()=>{})}`;

/** The answer that is already on its way, if this is the first time that somebody wants it. */
export function askedEarly(url: string, init?: RequestInit): Promise<Response> | null {
  if (url !== URL || init) return null;
  const answer = window.askedEarly ?? null;
  window.askedEarly = null;
  return answer;
}
