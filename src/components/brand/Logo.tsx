import { MARK, WORDMARK } from "./mark";
import { cn } from "@/lib/utils";

interface LogoProps {
  className?: string;
  /** Leave out the Latin name when the mark stands alone. */
  markOnly?: boolean;
}

/** कल crossed out, then the name. Colour comes from `currentColor`; the strike is always red. */
export function Logo({ className, markOnly = false }: LogoProps) {
  const width = markOnly ? MARK.width : MARK.width + WORDMARK.gap + WORDMARK.width;
  return (
    <svg
      viewBox={`0 0 ${width} ${MARK.height}`}
      className={cn("block h-10 w-auto overflow-visible", className)}
      role="img"
      aria-label="KalNahi"
    >
      <path d={MARK.letters} fill="currentColor" />
      <path d={MARK.strike} className="fill-stop" />
      {!markOnly && (
        <path d={WORDMARK.letters} fill="currentColor" transform={`translate(${MARK.width + WORDMARK.gap} 0)`} />
      )}
    </svg>
  );
}
