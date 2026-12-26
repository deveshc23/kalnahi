import { cn } from "@/lib/utils";

interface StruckProps {
  children: string;
  /** Whether the line is drawn. */
  on: boolean;
  /** Animate the line on first render, not only when `on` changes. */
  drawOnMount?: boolean;
  tone?: "ink" | "stop";
  className?: string;
  lang?: string;
}

/** Text that can be crossed out. The line travels along each wrapped row, the way a pen would. */
export function Struck({ children, on, drawOnMount = false, tone = "ink", className, lang }: StruckProps) {
  return (
    <span
      className={cn("struck", className)}
      data-on={on}
      data-draw={drawOnMount}
      lang={lang}
      style={
        tone === "stop"
          ? ({ "--struck-color": "var(--color-stop)", "--struck-weight": "0.15em" } as React.CSSProperties)
          : undefined
      }
    >
      <span>{children}</span>
      <span className="struck-line" aria-hidden="true">
        <span>{children}</span>
      </span>
    </span>
  );
}
