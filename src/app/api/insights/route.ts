import { NextResponse } from "next/server";
import { getInsightsData } from "@/db/repositories";
import { computeUiPolicy, DEFAULT_POLICY_WEIGHTS, type SupportedLanguage } from "@/domain/policyEngine";
import { errorResponse } from "@/lib/errors";
import { getOrCreateSession } from "@/lib/requestSession";
import { attachSessionCookie } from "@/lib/session";

export async function GET() {
  try {
    const { sessionId, isNew } = await getOrCreateSession(true);
    const data = await getInsightsData(sessionId);
    const global = data.profiles.find((p) => p.taskCategory === "global");
    const uiPolicy = computeUiPolicy(
      global
        ? {
            simplicityPref: global.simplicityPref,
            voicePref: global.voicePref,
            safetyStrictness: global.safetyStrictness,
            assertivenessPref: global.assertivenessPref,
            preferredLanguage: global.preferredLanguage as SupportedLanguage,
            sampleCount: global.sampleCount,
          }
        : DEFAULT_POLICY_WEIGHTS
    );

    const res = NextResponse.json({
      ...data,
      uiPolicy,
    });
    return isNew ? attachSessionCookie(res, sessionId) : res;
  } catch (err) {
    return errorResponse(err);
  }
}
