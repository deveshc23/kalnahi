import { NextResponse } from "next/server";
import { ensureSessionAndSeed } from "@/db/seed";
import { errorResponse } from "@/lib/errors";
import { getOrCreateSession } from "@/lib/requestSession";
import { attachSessionCookie } from "@/lib/session";

export async function POST() {
  try {
    const { sessionId, isNew } = await getOrCreateSession(false);
    await ensureSessionAndSeed(sessionId, true);
    const res = NextResponse.json({ ok: true, seeded: true });
    return isNew ? attachSessionCookie(res, sessionId) : res;
  } catch (err) {
    return errorResponse(err);
  }
}
