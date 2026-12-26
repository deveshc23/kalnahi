import Link from "next/link";
import { Check, FileText, MessageSquareText, PhoneCall } from "lucide-react";
import { button } from "@/components/ui/button";
import type { ComputedUiPolicy } from "@/domain/policyEngine";
import { ListenButton } from "./ListenButton";
import type { MemoryCard, TaskStep } from "./types";

interface NextMoveProps {
  taskId: string;
  steps: TaskStep[];
  memory: MemoryCard | null;
  /** What the last call settled, such as a ticket number. */
  callOutcome: string | null;
  /** After a call the memory card also says what to wait for. */
  awaitingReply: boolean;
  policy: ComputedUiPolicy;
  hasDocument: boolean;
  onOpen: (section: "document" | "message") => void;
  onDone: (step: TaskStep) => void;
  onReplayed: () => void;
  onSilent: (message: string) => void;
}

/** Where you left off, and the one thing to do now. In guided mode it shows a single step, large. */
export function NextMove({ taskId, steps, memory, callOutcome, awaitingReply, policy, hasDocument, onOpen, onDone, onReplayed, onSilent }: NextMoveProps) {
  const current = steps.find((s) => s.isCompleted !== 1);
  const guided = policy.stepGranularity === "atomic";
  const description = (current?.stepType === "confirm_outcome" && callOutcome) || current?.descriptionPlain;
  /** The standard panel already opens with the outcome. */
  const repeats = description === memory?.lastSummary;
  const size = guided ? "lg" : "md";

  if (!current) {
    return (
      <section className="on-plate rounded-lg bg-plate p-6 text-plate-ink sm:p-8" aria-labelledby="next-title">
        <h2 id="next-title" className="text-3xl">
          Finished. Today, not tomorrow.
        </h2>
        <p className="mt-2 text-plate-ink-2">{callOutcome ?? memory?.lastSummary ?? "Every step is done."}</p>
        <Link href="/" className={button("onStop", "md", "mt-5")}>
          Back to your tasks
        </Link>
      </section>
    );
  }

  const listen = memory && (
    <ListenButton
      key="listen"
      taskId={taskId}
      variant={policy.autoAudioRecap || current.stepType === "reminder" ? "primary" : "quiet"}
      size={size}
      onReplayed={onReplayed}
      onSilent={onSilent}
    />
  );
  const act = (
    <StepAction key="act" step={current} taskId={taskId} hasDocument={hasDocument} size={size} onOpen={onOpen} onDone={onDone} />
  );
  const actionTicksIt = current.stepType === "confirm_outcome" || (current.stepType === "review_doc" && !hasDocument);

  return (
    <section className="rounded-lg bg-board p-6 sm:p-8" aria-labelledby="next-title">
      {guided ? (
        <>
          <p className="font-semibold">
            Step {current.stepOrder} of {steps.length}
          </p>
          <h2 id="next-title" className="mt-1 text-3xl">
            {current.title}
          </h2>
          <p className="mt-3 max-w-prose text-lg">{description}</p>
        </>
      ) : (
        <>
          <h2 id="next-title" className="text-xl">
            Where you left off
          </h2>
          {memory && (
            <p className="mt-2 max-w-prose">
              {memory.lastSummary} {awaitingReply && memory.nextAction}
            </p>
          )}
          <p className="mt-4 text-lg font-bold">{current.title}</p>
          {!repeats && <p className="max-w-prose">{description}</p>}
        </>
      )}
      <div className="mt-6 flex flex-wrap gap-3">
        {/* People who prefer listening get the recap first. */}
        {policy.autoAudioRecap ? [listen, act] : [act, listen]}
        {guided && !actionTicksIt && (
          <button type="button" onClick={() => onDone(current)} className={button("quiet", size)}>
            <Check className="size-5" aria-hidden="true" />
            I&apos;ve done this
          </button>
        )}
      </div>
    </section>
  );
}

function StepAction({
  step,
  taskId,
  hasDocument,
  size,
  onOpen,
  onDone,
}: {
  step: TaskStep;
  taskId: string;
  hasDocument: boolean;
  size: "md" | "lg";
  onOpen: (section: "document" | "message") => void;
  onDone: (step: TaskStep) => void;
}) {
  switch (step.stepType) {
    case "make_call":
      return (
        <Link href={`/tasks/${taskId}/call`} className={button("primary", size)}>
          <PhoneCall className="size-5" aria-hidden="true" />
          Start call
        </Link>
      );
    case "send_draft":
      return (
        <button type="button" onClick={() => onOpen("message")} className={button("primary", size)}>
          <MessageSquareText className="size-5" aria-hidden="true" />
          Read the message
        </button>
      );
    case "review_doc":
      return hasDocument ? (
        <button type="button" onClick={() => onOpen("document")} className={button("primary", size)}>
          <FileText className="size-5" aria-hidden="true" />
          See what it says
        </button>
      ) : (
        <button type="button" onClick={() => onDone(step)} className={button("primary", size)}>
          <Check className="size-5" aria-hidden="true" />
          Yes, that&apos;s right
        </button>
      );
    case "confirm_outcome":
      return (
        <button type="button" onClick={() => onDone(step)} className={button("primary", size)}>
          <Check className="size-5" aria-hidden="true" />
          I have it
        </button>
      );
    default:
      return null;
  }
}
