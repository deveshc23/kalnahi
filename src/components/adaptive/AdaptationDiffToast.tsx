"use client";

import { useEffect } from "react";
import { X } from "lucide-react";

export interface AdaptationDiff {
  reason: string;
  changes: Array<{ label: string; before: string; after: string }>;
}

interface AdaptationDiffToastProps {
  diff: AdaptationDiff | null;
  onDismiss: () => void;
}

/** The receipt for an adaptation: what KalNahi changed about itself, before and after. */
export function AdaptationDiffToast({ diff, onDismiss }: AdaptationDiffToastProps) {
  useEffect(() => {
    if (!diff) return;
    const timer = setTimeout(onDismiss, 9000);
    return () => clearTimeout(timer);
  }, [diff, onDismiss]);

  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-0 z-40">
      {diff && (
        <div className="on-plate rise pointer-events-auto bg-plate text-plate-ink">
          <div className="mx-auto flex max-w-6xl items-start gap-x-10 gap-y-3 px-4 py-4 max-lg:flex-wrap sm:px-6 lg:items-center">
            <p className="pr-10 lg:max-w-[26rem] lg:pr-0">
              <strong className="font-semibold">KalNahi just changed how it works with you.</strong>{" "}
              <span className="text-plate-ink-2 max-sm:sr-only">{diff.reason}</span>
            </p>
            {diff.changes.length > 0 && (
              <dl className="flex flex-1 flex-wrap gap-x-8 gap-y-2">
                {diff.changes.map((c) => (
                  <div key={c.label}>
                    <dt className="text-sm text-plate-ink-2">{c.label}</dt>
                    <dd className="leading-snug">
                      <s className="mr-2 text-plate-ink-2 decoration-lamp-stop decoration-2">
                        <span className="sr-only">Was </span>
                        {c.before}
                      </s>
                      <span className="font-semibold">
                        <span className="sr-only">Now </span>
                        {c.after}
                      </span>
                    </dd>
                  </div>
                ))}
              </dl>
            )}
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss"
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-md hover:bg-plate-2 max-lg:absolute max-lg:right-2 max-lg:top-2"
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
