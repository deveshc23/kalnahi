import { AppError } from "./errors";
import { getEnv } from "./env";

interface WindowEntry {
  timestamps: number[];
}

const buckets = new Map<string, WindowEntry>();
const WINDOW_MS = 60_000;

export function enforceRateLimit(sessionId: string, scope: string): void {
  const maxPerMin = getEnv().effectiveMockMode ? 120 : 20;
  const key = `${scope}:${sessionId}`;
  const now = Date.now();
  const entry = buckets.get(key) ?? { timestamps: [] };
  entry.timestamps = entry.timestamps.filter((ts) => now - ts < WINDOW_MS);

  if (entry.timestamps.length >= maxPerMin) {
    throw new AppError(
      "RATE_LIMITED",
      `Too many requests. Please wait a moment and try again (limit: ${maxPerMin}/min).`,
      429,
      true
    );
  }

  entry.timestamps.push(now);
  buckets.set(key, entry);
}
