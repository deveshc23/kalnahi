"use client";

import { ArrowRight, Sparkles, Volume2, X } from "lucide-react";

export interface AdaptationDiffPayload {
  title: string;
  reason: string;
  metrics: Array<{ label: string; before: string; after: string; highlight?: boolean }>;
  spokeAtPace?: number | null;
}

interface AdaptationDiffToastProps {
  diff: AdaptationDiffPayload | null;
  onDismiss: () => void;
}

/**
 * Unmistakable live receipt of closed-loop adaptation:
 * shows exact before → after scalar policy weights updating on screen in real time.
 */
export function AdaptationDiffToast({ diff, onDismiss }: AdaptationDiffToastProps) {
  if (!diff) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="animate-diff-toast fixed bottom-5 left-1/2 z-50 w-[min(92vw,520px)] rounded-2xl border border-[var(--accent-saffron)]/40 bg-[#111827] p-4 text-white shadow-2xl"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#f59e0b]/20 text-[#fbbf24]">
            <Sparkles className="h-4 w-4" />
          </span>
          <div>
            <p className="text-xs font-semibold tracking-wide text-[#fbbf24]">
              {diff.title}
            </p>
            <p className="text-[11px] text-white/75">{diff.reason}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss adaptation update"
          className="rounded-lg p-1 text-white/60 hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {diff.metrics.map((m) => (
          <div
            key={m.label}
            className="rounded-xl border border-white/10 bg-white/5 px-2.5 py-2"
          >
            <p className="text-[10px] text-white/60">{m.label}</p>
            <p className="mt-0.5 flex items-center gap-1 font-mono text-xs font-semibold">
              <span className="text-white/60">{m.before}</span>
              <ArrowRight className="h-3 w-3 text-[#fbbf24]" />
              <span className={m.highlight ? "text-[#34d399]" : "text-white"}>
                {m.after}
              </span>
            </p>
          </div>
        ))}
      </div>

      {diff.spokeAtPace && (
        <div className="mt-2.5 flex items-center gap-1.5 text-[11px] text-[#34d399]">
          <Volume2 className="h-3.5 w-3.5" />
          Re-reading calmly at {diff.spokeAtPace.toFixed(2)}× pace via Bulbul TTS
        </div>
      )}
    </div>
  );
}
