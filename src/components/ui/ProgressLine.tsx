import { cn } from "@/lib/utils";

interface ProgressLineProps {
  done: number;
  total: number;
  className?: string;
}

/**
 * The line across the top of a task. In Hindi the top line is drawn last and finishes the word;
 * here it is drawn as steps get done and is complete when the task is.
 */
export function ProgressLine({ done, total, className }: ProgressLineProps) {
  const share = total > 0 ? done / total : 0;
  return (
    <div
      role="progressbar"
      aria-label="Steps done"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={done}
      aria-valuetext={`${done} of ${total} steps done`}
      className={cn("line-track overflow-hidden", className)}
    >
      <div className="line-fill" style={{ transform: `scaleX(${share})` }} />
    </div>
  );
}
