import { NextResponse } from "next/server";
import { ensureSchema } from "@/db";
import { getEnv } from "@/lib/env";

export async function GET() {
  try {
    await ensureSchema();
    const env = getEnv();
    return NextResponse.json({
      ok: true,
      mockMode: env.effectiveMockMode,
      liveKeyConfigured: env.isLiveSarvamConfigured,
      dbReady: true,
      version: "0.1.0",
    });
  } catch {
    return NextResponse.json(
      { ok: false, dbReady: false, error: { code: "INTERNAL_ERROR", message: "Health check failed." } },
      { status: 500 }
    );
  }
}
