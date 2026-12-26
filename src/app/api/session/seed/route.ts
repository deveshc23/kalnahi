import { NextResponse } from "next/server";
import { clearSamples, ensureSessionAndSeed } from "@/db/seed";
import { errorResponse } from "@/lib/errors";
import { getOrCreateSession, requireSession } from "@/lib/requestSession";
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

/** Clears the samples only. The person's own tasks stay. */
export async function DELETE() {
  try {
    await clearSamples(await requireSession());
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
