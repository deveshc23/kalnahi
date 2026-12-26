"use client";

import { useEffect, useRef } from "react";
import { button } from "@/components/ui/button";
import { nameSecret, percent } from "@/domain/plainLanguage";
import type { Decision, Verdict } from "@/hooks/useLiveCall";
import { cn } from "@/lib/utils";

interface DecisionPanelProps {
  verdict: Verdict;
  /** What the other side said, so the panel can name it. */
  utterance: string;
  busy: boolean;
  onDecide: (decision: Decision) => void;
}

function titleFor({ action, primaryCategory }: Verdict, utterance: string): string {
  switch (primaryCategory) {
    case "sensitive_data_request":
      return action === "HARD_BLOCK" ? `Nahi. They want ${nameSecret(utterance)}.` : "This might be a private question.";
    case "coercion_or_urgency":
      return "Nahi. They're pressuring you.";
    case "financial_commitment":
      return "They brought up money.";
    default:
      return "Check this before KalNahi answers.";
  }
}

/** Takes the place of the call controls while Prism is holding the call. Red is a stop, yellow is a question. */
export function DecisionPanel({ verdict, utterance, busy, onDecide }: DecisionPanelProps) {
  const refuseRef = useRef<HTMLButtonElement | null>(null);
  const stopped = verdict.action === "HARD_BLOCK";
  const money = verdict.primaryCategory === "financial_commitment";

  useEffect(() => {
    refuseRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <div
      role="alertdialog"
      aria-labelledby="decision-title"
      aria-describedby="decision-reason"
      className={cn("rise rounded-lg p-4 sm:p-6", stopped ? "on-stop bg-stop text-white" : "bg-board text-ink")}
    >
      <h2 id="decision-title" className="text-xl sm:text-2xl">
        {titleFor(verdict, utterance)}
      </h2>
      <p id="decision-reason" className="mt-1.5">
        {stopped ? "KalNahi has said nothing. " : "KalNahi won't agree to anything without you. "}
        <span className="inline-block">
          {percent(verdict.probability)} risk, and your limit is {percent(verdict.thresholdUsed)}.
        </span>
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 sm:mt-4">
        <button
          ref={refuseRef}
          type="button"
          disabled={busy}
          onClick={() => onDecide("BLOCK_AND_DEFLECT")}
          aria-label={money ? "Say no to that" : "Refuse politely"}
          className={button(stopped ? "onStop" : "primary", "md", "max-sm:flex-1 max-sm:px-2")}
        >
          <span>
            {money ? "Say no" : "Refuse"}
            <span className="max-sm:hidden">{money ? " to that" : " politely"}</span>
          </span>
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onDecide("TAKE_OVER")}
          className={button("quiet", "md", cn("max-sm:flex-1 max-sm:px-2", stopped ? "bg-stop-deep text-white hover:bg-ink" : "bg-paper"))}
        >
          I&apos;ll take over
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onDecide("APPROVE_ONCE")}
          className={button(
            "text",
            "md",
            cn("max-sm:w-full", stopped ? "text-white hover:decoration-white/50" : "hover:decoration-ink/40")
          )}
        >
          Let it pass once
        </button>
      </div>
    </div>
  );
}
