import Link from "next/link";
import { Clock, PhoneCall } from "lucide-react";
import { button } from "@/components/ui/button";
import { ProgressLine } from "@/components/ui/ProgressLine";
import type { ComputedUiPolicy } from "@/domain/policyEngine";
import { isSample } from "@/domain/samples";
import { cn, formatDue, formatInr } from "@/lib/utils";
import { ListenButton } from "./ListenButton";
import { SampleTag } from "./SampleTag";
import type { MemoryCard, Task } from "./types";

interface TaskCardProps {
  task: Task;
  steps: { total: number; done: number };
  memory?: MemoryCard;
  vendorNote?: string;
  density: ComputedUiPolicy["density"];
  onSilent: (message: string) => void;
}

/** Calling is the next move for these; for paperwork, reading comes first. */
const CALL_FIRST = new Set(["refund_dispute", "booking_followup"]);

/** A task hanging from its line: a stem, and a top line that is drawn as steps get done. */
export function TaskCard({ task, steps, memory, vendorNote, density, onSilent }: TaskCardProps) {
  const due = formatDue(task.dueDate);
  const callFirst = CALL_FIRST.has(task.category);
  const compact = density === "compact";

  return (
    <article className="flex h-full flex-col">
      <ProgressLine done={steps.done} total={steps.total} />
      <div className={cn("flex flex-1 flex-col border-l-8 border-ink pl-5 pr-6 pt-5", compact ? "pb-6" : "pb-8")}>
        <h3 className="text-xl">
          <Link href={`/tasks/${task.id}`} prefetch className="hover:underline hover:decoration-2 hover:underline-offset-4">
            {task.title}
          </Link>
        </h3>

        <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
          {isSample(task) && <SampleTag />}
          {due && (
            <span className={cn("inline-flex items-center gap-1.5", due.soon ? "font-bold" : "text-ink-2")}>
              <Clock className="size-4.5" aria-hidden="true" />
              {due.label}
            </span>
          )}
          {steps.total > 0 && (
            <span className="text-ink-2">
              {steps.done} of {steps.total} steps done
            </span>
          )}
        </p>

        {!compact && (
          <p className="mt-1 text-ink-2">
            {[task.vendorName, task.amountInr ? formatInr(task.amountInr) : null].filter(Boolean).join(", ")}
            {task.snoozeCount > 0 && `. Put off ${task.snoozeCount === 1 ? "once" : `${task.snoozeCount} times`}.`}
          </p>
        )}

        {task.status === "blocked_safety" && (
          <p className="mt-3 font-bold text-stop">The last call was stopped. It&apos;s waiting for you.</p>
        )}

        {memory && (
          <p className="mt-4">
            <span className="mr-2 bg-board px-1.5 py-0.5 font-bold">Next</span>
            {memory.nextAction}
          </p>
        )}
        {vendorNote && !compact && <p className="mt-3 text-ink-2">{vendorNote}</p>}

        <div className="mt-auto flex flex-wrap items-center gap-2 pt-5">
          <Link href={`/tasks/${task.id}/call`} prefetch className={button(callFirst ? "primary" : "quiet", "md", callFirst ? "" : "order-2")}>
            <PhoneCall className="size-5" aria-hidden="true" />
            Practise the call
          </Link>
          <Link href={`/tasks/${task.id}`} prefetch className={button(callFirst ? "quiet" : "primary")}>
            Open
          </Link>
          {memory && (
            <span className="order-3">
              <ListenButton
                taskId={task.id}
                line={{ text: memory.spokenScript, language: memory.spokenLanguage }}
                compact
                onSilent={onSilent}
              />
            </span>
          )}
        </div>
      </div>
    </article>
  );
}
