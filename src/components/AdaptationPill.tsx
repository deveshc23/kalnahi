"use client";

import { Brain, ChevronDown, ChevronUp } from "lucide-react";
import { useState } from "react";
import type { ComputedUiPolicy, PolicyWeights } from "@/domain/policyEngine";

interface AdaptationPillProps {
  policy: ComputedUiPolicy;
  weights?: PolicyWeights;
  latestReason?: string | null;
}

function Meter({ label, value, color }: { label: string; value: number; color: string }) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px] text-[var(--ink-secondary)]">
        <span>{label}</span>
        <span className="font-mono font-medium text-[var(--ink-primary)]">{pct}%</span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-muted)]">
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{ width: `${pct}%`, backgroundColor: color }}
        />
      </div>
    </div>
  );
}

export function AdaptationPill({ policy, weights, latestReason }: AdaptationPillProps) {
  const [open, setOpen] = useState(false);

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-white shadow-[0_1px_2px_rgba(20,24,31,0.03)]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left"
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-saffron-soft)] text-[var(--accent-saffron)]">
            <Brain className="h-3.5 w-3.5" />
          </span>
          <span className="truncate text-xs font-medium text-[var(--ink-primary)]">
            {policy.reasoningSummary}
          </span>
        </div>
        <span className="flex shrink-0 items-center gap-1 text-[11px] font-medium text-[var(--ink-muted)]">
          Why adapted
          {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </span>
      </button>

      {open && (
        <div className="border-t border-[var(--border-subtle)] px-4 py-3 text-xs">
          <div className="mb-3 flex flex-wrap gap-2">
            <span className="rounded-md bg-[var(--bg-muted)] px-2 py-1 text-[11px] text-[var(--ink-secondary)]">
              Layout: <strong className="text-[var(--ink-primary)]">{policy.density}</strong> ({policy.fontScale}x)
            </span>
            <span className="rounded-md bg-[var(--bg-muted)] px-2 py-1 text-[11px] text-[var(--ink-secondary)]">
              Steps: <strong className="text-[var(--ink-primary)]">{policy.stepGranularity}</strong>
            </span>
            <span className="rounded-md bg-[var(--bg-muted)] px-2 py-1 text-[11px] text-[var(--ink-secondary)]">
              Voice pace: <strong className="text-[var(--ink-primary)]">{policy.voicePace}x</strong>
            </span>
            <span className="rounded-md bg-[var(--bg-muted)] px-2 py-1 text-[11px] text-[var(--ink-secondary)]">
              Prism block ≥ <strong className="text-[var(--block-crimson)]">{Math.round(policy.hardBlockThreshold * 100)}%</strong>
            </span>
          </div>

          {weights && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Meter label="Clarity / Simplicity" value={weights.simplicityPref} color="#c96a12" />
              <Meter label="Voice Guidance" value={weights.voicePref} color="#2563eb" />
              <Meter label="Safety Strictness" value={weights.safetyStrictness} color="#be123c" />
              <Meter label="Call Firmness" value={weights.assertivenessPref} color="#0b7a53" />
            </div>
          )}

          {latestReason && (
            <p className="mt-3 rounded-lg bg-[var(--bg-muted)] px-3 py-2 text-[11px] text-[var(--ink-secondary)]">
              <strong className="text-[var(--ink-primary)]">Latest signal:</strong> {latestReason}
            </p>
          )}
          <p className="mt-2 text-[10px] text-[var(--ink-muted)]">
            No manual mode toggles — KalNahi continuously tunes itself from task stakes and feedback signals.
            {weights ? ` (${weights.sampleCount} signals learned so far)` : ""}
          </p>
        </div>
      )}
    </div>
  );
}
