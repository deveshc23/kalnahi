import { redactSensitiveText } from "@/domain/redactor";

type LogLevel = "info" | "warn" | "error";

function safeSerialize(meta?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!meta) return undefined;
  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(meta)) {
    const lower = key.toLowerCase();
    if (
      lower.includes("key") ||
      lower.includes("secret") ||
      lower.includes("token") ||
      lower.includes("cookie") ||
      lower.includes("authorization")
    ) {
      output[key] = "[REDACTED]";
    } else if (typeof value === "string") {
      output[key] = redactSensitiveText(value).slice(0, 400);
    } else {
      output[key] = value;
    }
  }
  return output;
}

function writeLog(level: LogLevel, event: string, meta?: Record<string, unknown>) {
  const payload = {
    ts: new Date().toISOString(),
    level,
    event,
    ...(safeSerialize(meta) ?? {}),
  };
  const line = JSON.stringify(payload);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export const logger = {
  info: (event: string, meta?: Record<string, unknown>) => writeLog("info", event, meta),
  warn: (event: string, meta?: Record<string, unknown>) => writeLog("warn", event, meta),
  error: (event: string, meta?: Record<string, unknown>) => writeLog("error", event, meta),
};
