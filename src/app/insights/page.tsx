"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PreferenceLine } from "@/components/adaptive/PreferenceLine";
import { AppHeader } from "@/components/AppHeader";
import { parseJson } from "@/components/tasks/types";
import { button } from "@/components/ui/button";
import { Notice } from "@/components/ui/Notice";
import type { FirewallAction, FirewallRiskCategory } from "@/domain/firewall";
import { LANGUAGE_NAMES, type SupportedLanguage } from "@/domain/languages";
import {
  ACTION_LABELS,
  CATEGORY_LABELS,
  DECISION_LABELS,
  PREFERENCES,
  RISK_LABELS,
  SIGNAL_LABELS,
  percent,
} from "@/domain/plainLanguage";
import type { ComputedUiPolicy, FeedbackSignalType, PolicyWeights, TaskCategory } from "@/domain/policyEngine";
import { useAdaptivePolicy } from "@/hooks/useAdaptivePolicy";
import { request } from "@/lib/api";
import { cn, formatWhen } from "@/lib/utils";

interface Profile extends PolicyWeights {
  id: string;
  taskCategory: TaskCategory | "global";
  preferredLanguage: SupportedLanguage;
}

interface FeedbackEvent {
  id: string;
  signalType: FeedbackSignalType;
  reason: string;
  beforeSnapshotJson: string;
  afterSnapshotJson: string;
  createdAt: string;
}

interface FirewallEvent {
  id: string;
  riskCategory: FirewallRiskCategory;
  probability: number;
  thresholdUsed: number;
  actionTaken: FirewallAction;
  userDecision: string | null;
  createdAt: string;
}

interface Insights {
  uiPolicy: ComputedUiPolicy;
  profiles: Profile[];
  feedbackEvents: FeedbackEvent[];
  firewallEvents: FirewallEvent[];
}

export default function InsightsPage() {
  const [data, setData] = useState<Insights | null>(null);
  const [mockMode, setMockMode] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState<Profile["taskCategory"]>("global");

  useAdaptivePolicy(data?.uiPolicy);

  const load = useCallback(async () => {
    try {
      setData(await request<Insights>("/api/insights"));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "This didn't load. Try again.");
    }
  }, []);

  useEffect(() => {
    void load();
    void request<{ mockMode: boolean }>("/api/health").then((h) => setMockMode(h.mockMode)).catch(() => undefined);
  }, [load]);

  const profiles = [...(data?.profiles ?? [])].sort((a, b) => Number(b.taskCategory === "global") - Number(a.taskCategory === "global"));
  const profile = profiles.find((p) => p.taskCategory === category) ?? profiles[0];
  const stopped = data?.firewallEvents.filter((e) => e.actionTaken === "HARD_BLOCK").length ?? 0;
  const asked = data?.firewallEvents.filter((e) => e.actionTaken === "ASK_USER").length ?? 0;

  return (
    <>
      <AppHeader mockMode={mockMode} />

      <main className="mx-auto max-w-6xl px-4 pb-24 pt-4 sm:px-6">
        <Link href="/" className="inline-flex min-h-11 items-center gap-2 font-semibold hover:underline hover:underline-offset-4">
          <ArrowLeft className="size-5" aria-hidden="true" />
          Your tasks
        </Link>

        <h1 className="mt-2 text-3xl sm:text-4xl">What KalNahi has learned</h1>
        <p className="mt-3 max-w-prose text-lg">
          Nothing here is hidden or decided for good. It moves with what you do, and every change is written down.
          {stopped + asked > 0 &&
            ` On your calls, Prism stopped ${stopped} ${stopped === 1 ? "request" : "requests"} and asked you about ${asked}.`}
        </p>

        {error && (
          <Notice tone="stop" className="mt-6">
            <p>{error}</p>
            <button type="button" onClick={() => void load()} className={button("text")}>
              Try again
            </button>
          </Notice>
        )}

        {!data && !error && <div role="status" aria-label="Loading" className="blink mt-10 h-48 border-l-8 border-t-8 border-rule" />}

        {data && profile && (
          <section className="mt-12" aria-labelledby="now-title">
            <h2 id="now-title" className="text-2xl">
              How it works with you now
            </h2>
            {profiles.length > 1 && (
              <fieldset className="mt-4 flex flex-wrap gap-2">
                <legend className="sr-only">Kind of task</legend>
                {profiles.map((p) => (
                  <label
                    key={p.id}
                    className={cn(
                      "flex min-h-11 cursor-pointer items-center rounded-md px-4 font-semibold has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink",
                      p === profile ? "bg-ink text-white" : "bg-wash hover:bg-rule"
                    )}
                  >
                    <input
                      type="radio"
                      name="category"
                      checked={p === profile}
                      onChange={() => setCategory(p.taskCategory)}
                      className="sr-only"
                    />
                    {CATEGORY_LABELS[p.taskCategory]}
                  </label>
                ))}
              </fieldset>
            )}
            <div className="mt-6 grid gap-x-14 gap-y-8 sm:grid-cols-2">
              {PREFERENCES.map((p) => (
                <PreferenceLine key={p.key} label={p.label} low={p.low} high={p.high} value={profile[p.key]} />
              ))}
            </div>
            <p className="mt-6 text-ink-2">
              Language: {LANGUAGE_NAMES[profile.preferredLanguage] ?? profile.preferredLanguage}. Based on{" "}
              {profile.sampleCount} {profile.sampleCount === 1 ? "signal" : "signals"} from you.
            </p>
          </section>
        )}

        {data && (
          <div className="mt-16 grid gap-x-14 gap-y-16 lg:grid-cols-2">
            <section aria-labelledby="caught-title">
              <h2 id="caught-title" className="text-2xl">
                What Prism caught on calls
              </h2>
              {data.firewallEvents.length === 0 ? (
                <p className="mt-3 max-w-prose">
                  Nothing yet. Start the call on a refund task, and the other side will ask for your OTP.
                </p>
              ) : (
                <ul className="mt-4 divide-y divide-rule border-y border-rule">
                  {data.firewallEvents.map((event) => (
                    <CaughtRow key={event.id} event={event} />
                  ))}
                </ul>
              )}
            </section>

            <section aria-labelledby="changed-title">
              <h2 id="changed-title" className="text-2xl">
                What changed, and why
              </h2>
              {data.feedbackEvents.length === 0 ? (
                <p className="mt-3">Nothing yet. It starts learning the first time you react to something.</p>
              ) : (
                <ol className="mt-4 divide-y divide-rule border-y border-rule">
                  {data.feedbackEvents.map((event) => (
                    <ChangeRow key={event.id} event={event} />
                  ))}
                </ol>
              )}
            </section>
          </div>
        )}
      </main>
    </>
  );
}

const TONES: Record<FirewallAction, { stem: string; fill: string }> = {
  HARD_BLOCK: { stem: "border-stop", fill: "bg-stop" },
  ASK_USER: { stem: "border-board", fill: "bg-board" },
  ALLOW: { stem: "border-rule", fill: "bg-ink-3" },
};

function CaughtRow({ event }: { event: FirewallEvent }) {
  const tone = TONES[event.actionTaken] ?? TONES.ALLOW;
  return (
    <li className="py-5">
      <div className={cn("border-l-8 pl-4", tone.stem)}>
        <p className="flex flex-wrap items-baseline justify-between gap-x-4">
          <span className="text-lg font-bold">{RISK_LABELS[event.riskCategory] ?? event.riskCategory}</span>
          <span className="text-sm text-ink-2">{formatWhen(event.createdAt)}</span>
        </p>
        <p>
          {ACTION_LABELS[event.actionTaken] ?? event.actionTaken}
          {event.userDecision && `. ${DECISION_LABELS[event.userDecision] ?? event.userDecision}`}.
        </p>
        <div className="relative mt-3 h-2 bg-rule" aria-hidden="true">
          <span className={cn("absolute inset-y-0 left-0", tone.fill)} style={{ width: percent(event.probability) }} />
          <span className="absolute -inset-y-1 w-0.5 bg-ink" style={{ left: percent(event.thresholdUsed) }} />
        </div>
        <p className="tnum mt-1.5 text-sm text-ink-2">
          Risk {percent(event.probability)}, limit {percent(event.thresholdUsed)}
        </p>
      </div>
    </li>
  );
}

function ChangeRow({ event }: { event: FeedbackEvent }) {
  const before = parseJson<Partial<PolicyWeights>>(event.beforeSnapshotJson, {});
  const after = parseJson<Partial<PolicyWeights>>(event.afterSnapshotJson, {});
  const moves = PREFERENCES.flatMap((p) => {
    const from = before[p.key];
    const to = after[p.key];
    if (typeof from !== "number" || typeof to !== "number" || percent(from) === percent(to)) return [];
    return [{ label: p.label, from: percent(from), to: percent(to) }];
  });

  return (
    <li className="py-5">
      <p className="flex flex-wrap items-baseline justify-between gap-x-4">
        <span className="text-lg font-bold">{SIGNAL_LABELS[event.signalType] ?? event.signalType}</span>
        <span className="text-sm text-ink-2">{formatWhen(event.createdAt)}</span>
      </p>
      <p>{event.reason}</p>
      {moves.length > 0 && (
        <dl className="tnum mt-2 flex flex-wrap gap-x-8 gap-y-1">
          {moves.map((m) => (
            <div key={m.label} className="flex items-baseline gap-2">
              <dt className="text-ink-2">{m.label}</dt>
              <dd>
                <s className="text-ink-3 decoration-stop decoration-2">
                  <span className="sr-only">was </span>
                  {m.from}
                </s>{" "}
                <strong className="font-bold">
                  <span className="sr-only">now </span>
                  {m.to}
                </strong>
              </dd>
            </div>
          ))}
        </dl>
      )}
    </li>
  );
}
