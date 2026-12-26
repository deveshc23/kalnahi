"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Square, Volume2 } from "lucide-react";
import { button } from "@/components/ui/button";
import { postJson } from "@/lib/api";
import { playAudioResponse, stopAudio, type SpokenLine } from "@/lib/audio";

interface ListenButtonProps {
  taskId: string;
  /** What to read. Without it, the task's own recap is read in the learned language. */
  line?: { text: string; language: string };
  variant?: "primary" | "quiet";
  size?: "md" | "lg";
  /** Icon only, for tight rows. */
  compact?: boolean;
  /** Called after a replay, which KalNahi learns from. */
  onReplayed?: () => void;
  /** Tells the person what to do when no sound can be played. */
  onSilent?: (message: string) => void;
}

/** Reads a recap aloud. Playing it a second time counts as "I prefer listening". */
export function ListenButton({
  taskId,
  line,
  variant = "quiet",
  size = "md",
  compact = false,
  onReplayed,
  onSilent,
}: ListenButtonProps) {
  const [phase, setPhase] = useState<"idle" | "loading" | "speaking">("idle");
  const [played, setPlayed] = useState(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stopAudio();
    };
  }, []);

  async function handleClick() {
    if (phase === "speaking") {
      stopAudio();
      return;
    }
    setPhase("loading");
    const isReplay = played && !line;
    try {
      const spoken = await postJson<SpokenLine>(`/api/tasks/${taskId}/speak`, {
        ...(line ? { text: line.text, language: line.language } : {}),
        isReplay,
      });
      if (!mounted.current) return;
      setPhase("speaking");
      const result = await playAudioResponse(spoken, () => mounted.current && setPhase("idle"));
      setPlayed(true);
      if (result !== "playing") onSilent?.("This browser has no voice for that language. The text is on the page.");
      if (isReplay) onReplayed?.();
    } catch (err) {
      setPhase("idle");
      onSilent?.(err instanceof Error ? err.message : "The recap couldn't be played. Try again.");
    }
  }

  const label = phase === "speaking" ? "Stop" : played ? "Play again" : "Listen";
  const Icon = phase === "loading" ? Loader2 : phase === "speaking" ? Square : Volume2;

  return (
    <button
      type="button"
      onClick={() => void handleClick()}
      disabled={phase === "loading"}
      aria-label={compact ? label : undefined}
      title={compact ? label : undefined}
      className={button(variant, size, compact ? "px-3" : undefined)}
    >
      <Icon className={phase === "loading" ? "size-5 animate-spin" : "size-5"} aria-hidden="true" />
      {!compact && label}
    </button>
  );
}
