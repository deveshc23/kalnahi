import { NextResponse } from "next/server";
import { getWorkspaceData } from "@/db/repositories";
import { getEnv } from "@/lib/env";
import { errorResponse } from "@/lib/errors";
import { getOrCreateSession } from "@/lib/requestSession";
import { attachSessionCookie } from "@/lib/session";

export async function GET() {
  try {
    const { sessionId, isNew } = await getOrCreateSession(true);
    const data = await getWorkspaceData(sessionId);
    const env = getEnv();

    const res = NextResponse.json({
      mockMode: env.effectiveMockMode,
      liveKeyConfigured: env.isLiveSarvamConfigured,
      ...data,
    });
    return isNew ? attachSessionCookie(res, sessionId) : res;
  } catch (err) {
    return errorResponse(err);
  }
}
