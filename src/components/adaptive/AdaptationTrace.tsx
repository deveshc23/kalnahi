import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { PREFERENCES, percent } from "@/domain/plainLanguage";
import type { ComputedUiPolicy, PolicyWeights } from "@/domain/policyEngine";
import { cn } from "@/lib/utils";
import { PreferenceLine } from "./PreferenceLine";

interface AdaptationTraceProps {
  policy: ComputedUiPolicy;
  weights: PolicyWeights;
  latestReason?: string | null;
  className?: string;
}

const LAYOUT_WORDS: Record<ComputedUiPolicy["density"], string> = {
  compact: "Short lists",
  balanced: "Standard",
  guided: "One step at a time",
};

/** "Why KalNahi adapted": the current setup in a sentence, and what it is based on. */
export function AdaptationTrace({ policy, weights, latestReason, className }: AdaptationTraceProps) {
  return (
    <details className={cn("group rounded-lg bg-wash", className)}>
      <summary className="flex min-h-14 list-none items-center justify-between gap-4 px-5 py-3 [&::-webkit-details-marker]:hidden">
        <span>{policy.reasoningSummary}</span>
        <span className="flex shrink-0 items-center gap-1 font-semibold">
          Why
          <ChevronDown className="size-5 transition-transform group-open:rotate-180" aria-hidden="true" />
        </span>
      </summary>

      <div className="space-y-6 px-5 pb-6 pt-2">
        {latestReason && <p className="max-w-prose">{latestReason}</p>}

        <div className="grid gap-x-10 gap-y-5 sm:grid-cols-2">
          {PREFERENCES.map((p) => (
            <PreferenceLine key={p.key} label={p.label} low={p.low} high={p.high} value={weights[p.key]} />
          ))}
        </div>

        <dl className="grid grid-cols-2 gap-x-10 gap-y-3 sm:grid-cols-4">
          {[
            ["Layout", LAYOUT_WORDS[policy.density]],
            ["Voice speed", `${policy.voicePace.toFixed(2)}×`],
            ["Asks you at", `${percent(policy.confirmThreshold)} risk`],
            ["Stops at", `${percent(policy.hardBlockThreshold)} risk`],
          ].map(([term, value]) => (
            <div key={term}>
              <dt className="text-sm text-ink-2">{term}</dt>
              <dd className="font-semibold">{value}</dd>
            </div>
          ))}
        </dl>

        <p className="text-sm text-ink-2">
          There is no settings page. KalNahi works this out from the task and from what you do
          {weights.sampleCount > 0
            ? `, ${weights.sampleCount} ${weights.sampleCount === 1 ? "signal" : "signals"} so far.`
            : "."}{" "}
          <Link href="/insights" className="font-semibold text-ink underline decoration-2 underline-offset-4">
            See everything it has learned
          </Link>
        </p>
      </div>
    </details>
  );
}
