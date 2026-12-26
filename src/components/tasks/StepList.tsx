import { Check } from "lucide-react";
import { Struck } from "@/components/ui/Struck";
import type { ComputedUiPolicy } from "@/domain/policyEngine";
import { cn } from "@/lib/utils";
import type { TaskStep } from "./types";

interface StepListProps {
  steps: TaskStep[];
  granularity: ComputedUiPolicy["stepGranularity"];
  /** What the last call settled. It stays on the step that keeps it, even once ticked. */
  callOutcome: string | null;
  onToggle: (step: TaskStep) => void;
}

/** Ticking a step draws the line through it. */
export function StepList({ steps, granularity, callOutcome, onToggle }: StepListProps) {
  const current = steps.find((s) => s.isCompleted !== 1);
  return (
    <ol className="divide-y divide-rule border-y border-rule">
      {steps.map((step) => {
        const done = step.isCompleted === 1;
        const kept = step.stepType === "confirm_outcome" ? callOutcome : null;
        return (
          <li key={step.id} aria-current={step === current ? "step" : undefined}>
            <label className={cn("flex cursor-pointer gap-4 hover:bg-wash", granularity === "concise" ? "py-2.5" : "py-4")}>
              <span className="relative mt-0.5 size-7 shrink-0">
                <input
                  type="checkbox"
                  checked={done}
                  onChange={() => onToggle(step)}
                  className="peer size-7 cursor-pointer appearance-none rounded-sm border-3 border-ink bg-paper checked:bg-ink"
                />
                <Check
                  className="pointer-events-none absolute inset-1 size-5 text-white opacity-0 peer-checked:opacity-100"
                  strokeWidth={3.5}
                  aria-hidden="true"
                />
              </span>
              <span className="min-w-0">
                <Struck on={done} className={cn("text-lg font-semibold leading-snug", done && "text-ink-3")}>
                  {step.title}
                </Struck>
                {kept ? (
                  <span className="mt-0.5 block">{kept}</span>
                ) : (
                  granularity !== "concise" && !done && <span className="mt-0.5 block text-ink-2">{step.descriptionPlain}</span>
                )}
              </span>
            </label>
          </li>
        );
      })}
    </ol>
  );
}
