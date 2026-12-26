"use client";

import { useEffect, useRef } from "react";
import { Volume2 } from "lucide-react";
import { button } from "@/components/ui/button";
import { Struck } from "@/components/ui/Struck";
import { LANGUAGE_NAMES, LANGUAGE_TO_BCP47, type SupportedLanguage } from "@/domain/languages";
import type { CallTurn } from "@/hooks/useLiveCall";
import { cn } from "@/lib/utils";

interface CallTranscriptProps {
  turns: CallTurn[];
  language: SupportedLanguage;
  otherSide: string;
  /** Someone is about to speak; keeps a place for the next line. */
  waitingFor: "agent" | "rep" | null;
  heldTurnId: string | null;
  onReplay: (turn: CallTurn) => void;
}

export function CallTranscript({ turns, language, otherSide, waitingFor, heldTurnId, onReplay }: CallTranscriptProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // Scroll the transcript itself, never the page.
  useEffect(() => {
    const box = scrollRef.current;
    box?.scrollTo({ top: box.scrollHeight, behavior: "smooth" });
  }, [turns, waitingFor]);

  // The controls below grow when a decision is needed; keep the line that caused it in view.
  useEffect(() => {
    const box = scrollRef.current;
    if (!box) return;
    const observer = new ResizeObserver(() => box.scrollTo({ top: box.scrollHeight }));
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  // Hinglish readers get translations in English.
  const readingLanguage: SupportedLanguage = language === "hinglish" ? "en" : language;

  return (
    <div
      ref={scrollRef}
      tabIndex={0}
      role="log"
      aria-label="Transcript"
      className="min-h-20 flex-1 overflow-y-auto overscroll-contain pb-4 pr-2"
    >
      <ol className="space-y-5">
        {turns.map((turn) =>
          turn.speaker === "system" ? (
            <li key={turn.id} className="rise text-ink-2">
              {turn.originalText}
            </li>
          ) : (
            <li key={turn.id} className={cn("rise border-l-8 pl-4 sm:pl-5", stemFor(turn))}>
              <p className="flex flex-wrap items-baseline gap-x-3">
                <span className="font-bold">{turn.speaker === "agent" ? "KalNahi" : otherSide}</span>
                {turn.latencyMs !== undefined && (
                  <span className="tnum text-sm text-ink-2">answered in {(turn.latencyMs / 1000).toFixed(1)} s</span>
                )}
                {turn.firewallStatus === "BLOCKED" && <span className="font-bold text-stop">Stopped by Prism</span>}
              </p>

              {turn.firewallStatus === "BLOCKED" ? (
                <Struck on drawOnMount tone="stop" lang={langOf(turn, language)} className="mt-0.5 text-lg">
                  {turn.originalText}
                </Struck>
              ) : (
                <p lang={langOf(turn, language)} className="mt-0.5 text-lg">
                  <span className={cn(turn.firewallStatus === "CONFIRM" && "box-decoration-clone bg-board px-1 py-0.5")}>
                    {turn.originalText}
                  </span>
                </p>
              )}

              {turn.translatedText && (
                <p className="mt-1.5 text-ink-2">
                  <span className="font-semibold text-ink">
                    {turn.speaker === "agent"
                      ? `Said in ${LANGUAGE_NAMES[turn.repLanguage ?? language]}:`
                      : `In ${LANGUAGE_NAMES[readingLanguage]}:`}
                  </span>{" "}
                  <span lang={bcp47(turn.speaker === "agent" ? (turn.repLanguage ?? language) : readingLanguage)}>
                    {turn.translatedText}
                  </span>
                </p>
              )}

              {turn.audio &&
                (heldTurnId === turn.id ? (
                  <button type="button" onClick={() => onReplay(turn)} className={button("primary", "md", "mt-2")}>
                    <Volume2 className="size-5" aria-hidden="true" />
                    Tap to hear this
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onReplay(turn)}
                    className="-ml-2 inline-flex min-h-9 items-center gap-1.5 rounded-md px-2 text-sm font-semibold text-ink-2 hover:bg-wash hover:text-ink"
                  >
                    <Volume2 className="size-4" aria-hidden="true" />
                    Play again
                  </button>
                ))}
            </li>
          )
        )}
        {waitingFor && (
          <li className="border-l-8 border-rule pl-4 sm:pl-5">
            <span className="font-bold text-ink-3">{waitingFor === "agent" ? "KalNahi" : otherSide}</span>
            <span className="blink mt-2 block h-1.5 w-24 bg-rule" />
          </li>
        )}
      </ol>
    </div>
  );
}

function bcp47(language: SupportedLanguage): string {
  return language === "hinglish" ? "hi-Latn" : LANGUAGE_TO_BCP47[language];
}

/** The other side's own words are in their language; everything else is in the person's. */
function langOf(turn: CallTurn, language: SupportedLanguage): string {
  return bcp47(turn.speaker === "rep" ? (turn.repLanguage ?? language) : language);
}

function stemFor(turn: CallTurn): string {
  if (turn.firewallStatus === "BLOCKED") return "border-stop";
  if (turn.firewallStatus === "CONFIRM") return "border-board";
  return turn.speaker === "agent" ? "border-ink" : "border-rule";
}
