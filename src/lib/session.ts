import crypto from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getEnv } from "./env";

export const SESSION_COOKIE_NAME = "kalnahi_session";
const COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

function signSessionId(sessionId: string): string {
  const secret = getEnv().SESSION_SECRET;
  return crypto.createHmac("sha256", secret).update(sessionId).digest("base64url");
}

function verifyToken(token: string | undefined): string | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [sessionId, signature] = parts;
  if (!sessionId || !signature || !sessionId.startsWith("sess_")) return null;

  const expected = signSessionId(sessionId);
  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  return sessionId;
}

export function generateSessionId(): string {
  return `sess_${crypto.randomBytes(16).toString("hex")}`;
}

export async function readVerifiedSessionId(): Promise<string | null> {
  const store = await cookies();
  return verifyToken(store.get(SESSION_COOKIE_NAME)?.value);
}

export function attachSessionCookie(res: NextResponse, sessionId: string): NextResponse {
  const signed = `${sessionId}.${signSessionId(sessionId)}`;
  res.cookies.set(SESSION_COOKIE_NAME, signed, {
    httpOnly: true,
    sameSite: "lax",
    secure: getEnv().NODE_ENV === "production",
    path: "/",
    maxAge: COOKIE_MAX_AGE,
  });
  return res;
}

export function clearSessionCookie(res: NextResponse): NextResponse {
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: getEnv().NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return res;
}
