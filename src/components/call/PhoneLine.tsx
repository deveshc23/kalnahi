import type { CallPhase } from "@/hooks/useLiveCall";
import { cn } from "@/lib/utils";

interface PhoneLineProps {
  phase: CallPhase;
  /** Set while Prism is holding the call. */
  held: "stop" | "ask" | null;
  otherSide: string;
  /** The language picker for each end of the line. */
  kalnahiSpeaks: React.ReactNode;
  otherSideSpeaks: React.ReactNode;
  /** The two ends speak different languages. */
  relaying: boolean;
  /** On a phone, leave the room to a pending decision. */
  hidePickersOnPhone: boolean;
}

const STAGES: ReadonlyArray<{ phase: CallPhase; label: string }> = [
  { phase: "listening", label: "Listening" },
  { phase: "checking", label: "Checking it's safe" },
  { phase: "thinking", label: "Thinking" },
  { phase: "speaking", label: "Speaking" },
];

// Fixed heights, so server and browser draw the same wave.
const BARS = Array.from({ length: 88 }, (_, i) => ({
  peak: 0.25 + 0.75 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.61)),
  at: -((i * 137) % 900),
}));

function announce(phase: CallPhase, held: PhoneLineProps["held"]): string {
  if (held === "stop") return "The line is cut until you decide";
  if (held === "ask") return "On hold until you decide";
  if (phase === "connecting") return "Connecting";
  if (phase === "ended") return "Call over";
  if (phase === "idle") return "Their turn to speak";
  return STAGES.find((s) => s.phase === phase)?.label ?? "";
}

/** The line between KalNahi and the other side. It waves when someone talks, and is cut when Prism says stop. */
export function PhoneLine({
  phase,
  held,
  otherSide,
  kalnahiSpeaks,
  otherSideSpeaks,
  relaying,
  hidePickersOnPhone,
}: PhoneLineProps) {
  const live = phase === "listening" || phase === "speaking" || phase === "connecting";
  const stageIndex = STAGES.findIndex((s) => s.phase === phase);

  return (
    <div>
      <div className="flex items-center gap-3 sm:gap-5">
        <span className="font-bold">KalNahi</span>
        <div
          className={cn("voice-line relative h-11 flex-1 sm:h-14", held === "stop" ? "text-stop" : phase === "ended" ? "text-rule" : "text-ink")}
          data-live={live}
          aria-hidden="true"
        >
          {held === "stop" ? (
            <>
              <span className="absolute left-0 right-[calc(50%+1.5rem)] top-1/2 h-2 -translate-y-1/2 bg-current" />
              <span className="absolute left-[calc(50%+1.5rem)] right-0 top-1/2 h-2 -translate-y-1/2 bg-current" />
              <span className="absolute left-[calc(50%-1.5rem)] top-1/2 h-10 w-2 sm:h-12 -translate-y-1/2 rotate-12 bg-current" />
              <span className="absolute left-[calc(50%+1rem)] top-1/2 h-10 w-2 sm:h-12 -translate-y-1/2 rotate-12 bg-current" />
            </>
          ) : (
            <>
              <span
                className={cn("absolute inset-x-0 top-1/2 h-2 -translate-y-1/2", held !== "ask" && "bg-current")}
                style={
                  held === "ask"
                    ? { background: "repeating-linear-gradient(90deg, currentColor 0 18px, transparent 18px 30px)" }
                    : undefined
                }
              />
              <span className="absolute inset-0 flex items-center justify-between">
                {BARS.map((bar, i) => (
                  <span
                    key={i}
                    className={cn("voice-bar h-full w-1 bg-current", held === "ask" && "hidden", i % 3 !== 0 && "max-sm:hidden")}
                    style={{ "--peak": bar.peak, "--at": `${bar.at}ms` } as React.CSSProperties}
                  />
                ))}
              </span>
            </>
          )}
        </div>
        <span className="max-w-[8rem] truncate font-bold sm:max-w-[14rem]">{otherSide}</span>
      </div>

      <p role="status" className="sr-only">
        {announce(phase, held)}
      </p>
      <div className="grid grid-cols-2 items-center gap-x-4 gap-y-1 sm:grid-cols-[1fr_auto_1fr]">
        <div className={cn(hidePickersOnPhone && "max-lg:hidden")}>{kalnahiSpeaks}</div>
        <div className="min-h-7 max-sm:order-last max-sm:col-span-2 sm:text-center" aria-hidden="true">
          {stageIndex >= 0 && !held ? (
            <ol className="flex flex-wrap gap-x-6 sm:justify-center">
              {STAGES.map((stage, i) => (
                <li key={stage.phase} className={cn(i === stageIndex ? "font-bold" : "text-ink-3", i !== stageIndex && "max-sm:hidden")}>
                  {stage.label}
                </li>
              ))}
            </ol>
          ) : (
            <p className={cn("font-bold", held === "stop" && "text-stop")}>{announce(phase, held)}</p>
          )}
        </div>
        <div className={cn("justify-self-end", hidePickersOnPhone && "max-lg:hidden")}>{otherSideSpeaks}</div>
      </div>
      {relaying && phase !== "ended" && !held && <p className="text-center text-ink-2 max-sm:hidden">Mayura translates both ways.</p>}
    </div>
  );
}
