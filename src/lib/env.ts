import { z } from "zod";

const EnvSchema = z.object({
  MOCK_MODE: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v !== "false"),
  SARVAM_API_KEY: z.string().optional().default(""),
  SARVAM_BASE_URL: z.string().url().optional().default("https://api.sarvam.ai"),
  DATABASE_URL: z.string().optional().default("file:./data/kalnahi.db"),
  DATABASE_AUTH_TOKEN: z.string().optional().default(""),
  SESSION_SECRET: z
    .string()
    .min(16)
    .optional()
    .default("dev-only-change-me-to-a-long-random-secret-key-please"),
  NODE_ENV: z.enum(["development", "production", "test"]).optional().default("development"),
});

export type AppEnv = z.infer<typeof EnvSchema> & {
  isLiveSarvamConfigured: boolean;
  effectiveMockMode: boolean;
};

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (cachedEnv && process.env.NODE_ENV !== "test") {
    return cachedEnv;
  }

  const parsed = EnvSchema.safeParse({
    MOCK_MODE: process.env.MOCK_MODE,
    SARVAM_API_KEY: process.env.SARVAM_API_KEY,
    SARVAM_BASE_URL: process.env.SARVAM_BASE_URL,
    DATABASE_URL: process.env.DATABASE_URL,
    DATABASE_AUTH_TOKEN: process.env.DATABASE_AUTH_TOKEN,
    SESSION_SECRET: process.env.SESSION_SECRET,
    NODE_ENV: process.env.NODE_ENV,
  });

  if (!parsed.success) {
    throw new Error(`Invalid environment configuration: ${parsed.error.message}`);
  }

  const data = parsed.data;
  const isLiveSarvamConfigured = data.SARVAM_API_KEY.trim().length > 0;
  // Safe fallback: if MOCK_MODE=false was requested without a key, stay in mock mode safely
  const effectiveMockMode = data.MOCK_MODE || !isLiveSarvamConfigured;

  const env: AppEnv = {
    ...data,
    isLiveSarvamConfigured,
    effectiveMockMode,
  };

  if (process.env.NODE_ENV !== "test") {
    cachedEnv = env;
  }
  return env;
}
