import { ensureSessionAndSeed } from "@/db/seed";
import { AppError } from "./errors";
import { generateSessionId, readVerifiedSessionId } from "./session";

export async function getOrCreateSession(autoSeed = true): Promise<{
  sessionId: string;
  isNew: boolean;
}> {
  const existing = await readVerifiedSessionId();
  if (existing) {
    await ensureSessionAndSeed(existing, false);
    return { sessionId: existing, isNew: false };
  }
  const fresh = generateSessionId();
  await ensureSessionAndSeed(fresh, autoSeed);
  return { sessionId: fresh, isNew: true };
}

export async function requireSession(): Promise<string> {
  const existing = await readVerifiedSessionId();
  if (!existing) {
    throw new AppError("UNAUTHORIZED_SESSION", "No active session found. Reload the workspace to continue.", 401, false);
  }
  return existing;
}
