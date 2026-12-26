"use client";

import { useState } from "react";
import { Mic, Send, Square } from "lucide-react";
import { button } from "@/components/ui/button";
import type { RepMode } from "@/hooks/useLiveCall";
import { formatClock, useRecorder, type VoiceClip } from "@/hooks/useRecorder";
import { cn } from "@/lib/utils";

interface CallControlsProps {
  mode: RepMode;
  onModeChange: (mode: RepMode) => void;
  otherSide: string;
  disabled: boolean;
  /** The other side has nothing new to add, so ending the call is the next move. */
  wrapUp: boolean;
  onSimulate: () => void;
  onText: (text: string) => Promise<boolean>;
  onClip: (clip: VoiceClip) => void;
  onMicUnavailable: () => void;
  onEnd: () => void;
}

const MODES: ReadonlyArray<{ value: RepMode; label: string }> = [
  { value: "ai_rep_sim", label: "AI plays the rep" },
  { value: "human_mic", label: "I play the rep" },
];

/** Who speaks for the other side, and the button that lets them speak. */
export function CallControls({
  mode,
  onModeChange,
  otherSide,
  disabled,
  wrapUp,
  onSimulate,
  onText,
  onClip,
  onMicUnavailable,
  onEnd,
}: CallControlsProps) {
  const [text, setText] = useState("");
  const recorder = useRecorder(onClip, onMicUnavailable);

  return (
    <div>
      <fieldset disabled={recorder.recording} className="mb-4 inline-flex rounded-md bg-wash p-1">
        <legend className="sr-only">Who plays the support rep</legend>
        {MODES.map((m) => (
          <label
            key={m.value}
            className={cn(
              "flex min-h-10 cursor-pointer items-center rounded-sm px-4 font-semibold has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink",
              mode === m.value ? "bg-ink text-white" : "text-ink-2 hover:text-ink"
            )}
          >
            <input
              type="radio"
              name="rep-mode"
              value={m.value}
              checked={mode === m.value}
              onChange={() => onModeChange(m.value)}
              className="sr-only"
            />
            {m.label}
          </label>
        ))}
      </fieldset>

      {mode === "ai_rep_sim" ? (
        <div className="flex flex-wrap gap-3">
          {wrapUp && (
            <button type="button" onClick={onEnd} disabled={disabled} className={button("primary", "lg", "flex-1")}>
              End the call and save it
            </button>
          )}
          <button
            type="button"
            onClick={onSimulate}
            disabled={disabled}
            className={button(wrapUp ? "quiet" : "primary", "lg", "flex-1")}
          >
            Hear what {otherSide} says
          </button>
        </div>
      ) : (
        <form
          className="flex flex-wrap gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const line = text.trim();
            if (line && (await onText(line))) setText("");
          }}
        >
          <button
            type="button"
            disabled={disabled && !recorder.recording}
            onClick={() => (recorder.recording ? recorder.stop() : void recorder.start())}
            className={button(recorder.recording ? "stop" : "primary", "lg", "max-sm:w-full")}
          >
            {recorder.recording ? <Square className="size-5 fill-current" aria-hidden="true" /> : <Mic className="size-5" aria-hidden="true" />}
            {recorder.recording ? (
              <span>
                Stop <span className="tnum">{formatClock(recorder.seconds)}</span>
              </span>
            ) : (
              "Speak as the rep"
            )}
          </button>
          <div className="flex min-w-0 flex-1 gap-2">
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              disabled={disabled || recorder.recording}
              maxLength={1500}
              aria-label="Type the rep's line"
              placeholder="Or type it: Sir, OTP bata dijiye"
              className="min-h-14 min-w-0 flex-1 rounded-md bg-wash px-4 text-lg placeholder:text-ink-3 disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={disabled || recorder.recording || !text.trim()}
              aria-label="Say this line"
              className={button("quiet", "lg", "px-4")}
            >
              <Send className="size-5" aria-hidden="true" />
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
