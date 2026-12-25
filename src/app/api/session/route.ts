import { NextResponse } from "next/server";
import { deleteSessionAllData } from "@/db/repositories";
import { errorResponse } from "@/lib/errors";
import { readVerifiedSessionId, clearSessionCookie } from "@/lib/session";

export async function DELETE() {
  try {
    const sessionId = await readVerifiedSessionId();
    if (sessionId) {
      await deleteSessionAllData(sessionId);
    }
    const res = NextResponse.json({ ok: true, deleted: true });
    return clearSessionCookie(res);
  } catch (err) {
    return errorResponse(err);
  }
}
