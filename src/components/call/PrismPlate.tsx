"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import type { FirewallAction, PrismScores } from "@/domain/firewall";
import { RISK_LABELS, percent } from "@/domain/plainLanguage";
import { cn } from "@/lib/utils";

interface PrismPlateProps {
  scores: PrismScores;
  action: FirewallAction;
  reason: string;
  confirmThreshold: number;
  hardBlockThreshold: number;
  ended?: boolean;
}

const STATES: Record<FirewallAction, { title: string; lamp: string; index: number }> = {
  HARD_BLOCK: { title: "Stopped", lamp: "bg-lamp-stop", index: 0 },
  ASK_USER: { title: "Your decision", lamp: "bg-board", index: 1 },
  ALLOW: { title: "Safe to go on", lamp: "bg-lamp-go", index: 2 },
};

/** Prism's verdict as a signal: one lamp lit, and every score on a line with its limit marked. */
export function PrismPlate({ scores, action, reason, confirmThreshold, hardBlockThreshold, ended = false }: PrismPlateProps) {
  const [open, setOpen] = useState(false);
  const state = ended ? { title: "Call over", lamp: "bg-plate-2", index: 2 } : STATES[action];

  const rows = [
    { label: RISK_LABELS.sensitive_data_request, value: scores.sensitiveDataRequest, limit: hardBlockThreshold, verb: "stops" },
    { label: RISK_LABELS.coercion_or_urgency, value: scores.coercionOrUrgency, limit: Math.max(0.76, hardBlockThreshold), verb: "stops" },
    { label: RISK_LABELS.financial_commitment, value: scores.financialCommitment, limit: confirmThreshold, verb: "asks you" },
    { label: RISK_LABELS.retention_stall, value: scores.retentionStall },
  ];

  return (
    <section aria-labelledby="prism-title" className="on-plate rounded-lg bg-plate text-plate-ink">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="prism-scores"
        className="flex min-h-12 w-full items-center gap-4 px-4 py-1.5 text-left lg:hidden"
      >
        <Lamps lit={state} small />
        <span className="flex-1 text-lg font-bold">{state.title}</span>
        <ChevronDown className={cn("size-6 transition-transform", open && "rotate-180")} aria-hidden="true" />
        <span className="sr-only">Show Prism&apos;s scores</span>
      </button>

      <div id="prism-scores" className={cn("px-5 pb-6 lg:block lg:p-6", !open && "max-lg:hidden")}>
        <div className="flex items-center gap-5 max-lg:hidden">
          <Lamps lit={state} />
          <div>
            <h2 id="prism-title" className="text-2xl">
              {state.title}
            </h2>
            <p className="text-sm text-plate-ink-2">Sarvam Prism, on every line</p>
          </div>
        </div>
        <p className="lg:mt-5">{reason}</p>

        <dl className="mt-5 space-y-3.5">
          {rows.map((row) => (
            <ScoreLine key={row.label} {...row} />
          ))}
          <ScoreLine label={RISK_LABELS.goal_alignment} value={scores.goalAlignment} good />
        </dl>
      </div>
    </section>
  );
}

function Lamps({ lit, small = false }: { lit: { lamp: string; index: number }; small?: boolean }) {
  return (
    <span className={cn("flex shrink-0 rounded-full border-2 border-plate-2 p-1.5", small ? "gap-1" : "flex-col gap-1.5")} aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className={cn("rounded-full transition-colors duration-200", small ? "size-4" : "size-6", i === lit.index ? lit.lamp : "bg-plate-2")}
        />
      ))}
    </span>
  );
}

interface ScoreLineProps {
  label: string;
  value: number;
  /** Where KalNahi steps in, and what it does there. */
  limit?: number;
  verb?: string;
  /** High is good here, unlike the risks. */
  good?: boolean;
}

function ScoreLine({ label, value, limit, verb, good = false }: ScoreLineProps) {
  const over = limit !== undefined && value >= limit;
  const fill = good ? "bg-lamp-go" : over ? (verb === "stops" ? "bg-lamp-stop" : "bg-board") : "bg-plate-ink-2";
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <dt>
          <span className={cn("mr-2", over ? "font-bold" : "text-plate-ink-2")}>{label}</span>
          {limit !== undefined && (
            <span className="inline-block text-sm text-plate-ink-2">
              {verb} at {percent(limit)}
            </span>
          )}
        </dt>
        <dd className="tnum font-bold">{percent(value)}</dd>
      </div>
      <div className="relative mt-1.5 h-2 bg-plate-2" aria-hidden="true">
        <span
          className={cn("absolute inset-y-0 left-0 origin-left transition-[width,background-color] duration-500", fill)}
          style={{ width: percent(value) }}
        />
        {limit !== undefined && <span className="absolute -inset-y-1 w-0.5 bg-white" style={{ left: percent(limit) }} />}
      </div>
    </div>
  );
}
