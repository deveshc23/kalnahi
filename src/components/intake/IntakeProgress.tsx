"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export interface IntakeStage {
  label: string;
  /** The Sarvam model doing the work. */
  model: string;
  /** Roughly how long it takes, so the line keeps pace with the real request. */
  estimateMs: number;
}

export function stagesFor(input: { voice: boolean; document: boolean; mockMode: boolean }): IntakeStage[] {
  const pace = (live: number) => (input.mockMode ? 420 : live);
  return [
    ...(input.voice ? [{ label: "Listening to your note", model: "Saaras v4", estimateMs: pace(2500) }] : []),
    ...(input.document ? [{ label: "Reading the document", model: "Document AI", estimateMs: pace(9000) }] : []),
    { label: "Splitting it into tasks and writing the messages", model: "Sarvam 105B", estimateMs: pace(5000) },
    { label: "Weighing what's at stake", model: "Sarvam Prism", estimateMs: pace(2000) },
  ];
}

/** Draws the line one stage at a time. The last stage stays open until the response is in. */
export function IntakeProgress({ stages }: { stages: IntakeStage[] }) {
  const [active, setActive] = useState(0);

  useEffect(() => {
    const stage = stages[active];
    if (!stage || active >= stages.length - 1) return;
    const timer = setTimeout(() => setActive((n) => n + 1), stage.estimateMs);
    return () => clearTimeout(timer);
  }, [active, stages]);

  return (
    <ol aria-label="Progress" className="grid gap-4 sm:auto-cols-fr sm:grid-flow-col sm:gap-1">
      {stages.map((stage, i) => (
        <li key={stage.label} aria-current={i === active ? "step" : undefined}>
          <span
            className={cn("block h-1.5", i <= active ? "bg-ink" : "bg-rule", i === active && "blink")}
            aria-hidden="true"
          />
          <span className={cn("mt-2 block pr-4 leading-snug", i === active ? "font-semibold" : "text-ink-2")}>
            {stage.label}
          </span>
          <span className="block text-sm text-ink-2">{stage.model}</span>
        </li>
      ))}
    </ol>
  );
}
