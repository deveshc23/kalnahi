"use client";

import { useEffect, useState } from "react";
import type { SupportedLanguage } from "@/domain/languages";
import { cn } from "@/lib/utils";
import { HINDI_PAIR, type WordPair } from "./words";

/** Space the tilted strike needs beyond the letters, in glyph units. */
const MARGIN = 62;
const WORD_GAP = 300;
const ROW_GAP = 215;

/** Loads the word pair for a language. Hinglish speakers see the Hindi word, which is also the logo. */
function useWordPair(language: SupportedLanguage) {
  const [loaded, setLoaded] = useState<{ language: SupportedLanguage; pair: WordPair }>({
    language: "hinglish",
    pair: HINDI_PAIR,
  });

  useEffect(() => {
    if (language === "hinglish" || language === "hi") {
      setLoaded((current) => (current.pair === HINDI_PAIR ? current : { language, pair: HINDI_PAIR }));
      return;
    }
    let cancelled = false;
    void import("./words.more").then(({ MORE_PAIRS }) => {
      if (!cancelled) setLoaded({ language, pair: MORE_PAIRS[language] });
    });
    return () => {
      cancelled = true;
    };
  }, [language]);

  return loaded;
}

function layout(pair: WordPair, direction: "stack" | "row") {
  const { tomorrow, today } = pair;
  const width = (w: { x0: number; x1: number }) => w.x1 - w.x0;
  const below = Math.max(-today.bottom, today.under ? 250 : 0);

  if (direction === "row") {
    const baseline = Math.max(tomorrow.top, today.top);
    return {
      first: { x: -tomorrow.x0, y: baseline },
      second: { x: width(tomorrow) + WORD_GAP - today.x0, y: baseline },
      width: width(tomorrow) + WORD_GAP + width(today),
      height: baseline + Math.max(-tomorrow.bottom, below),
    };
  }
  const secondBaseline = tomorrow.top - tomorrow.bottom + ROW_GAP + today.top;
  return {
    first: { x: -tomorrow.x0, y: tomorrow.top },
    second: { x: -today.x0, y: secondBaseline },
    width: Math.max(width(tomorrow), width(today)),
    height: secondBaseline + below,
  };
}

interface TomorrowTodayProps {
  language: SupportedLanguage;
  direction: "stack" | "row";
  className?: string;
}

/**
 * The brand in two words: the line drops off "tomorrow" and strikes it out,
 * then the line that finishes a Hindi word is drawn over "today".
 */
export function TomorrowToday({ language, direction, className }: TomorrowTodayProps) {
  const { language: shown, pair } = useWordPair(language);
  const { tomorrow, today } = pair;
  const box = layout(pair, direction);

  const strikeMotion = tomorrow.band
    ? {
        "data-from": "topline",
        style: {
          "--drop": `${tomorrow.mid - (tomorrow.band[0] + tomorrow.band[1]) / 2}px`,
          "--tilt": `${tomorrow.angle}deg`,
        } as React.CSSProperties,
      }
    : { "data-from": "left" };

  return (
    <svg
      key={shown}
      viewBox={`${-MARGIN} 0 ${box.width + MARGIN * 2} ${box.height}`}
      preserveAspectRatio="xMinYMid meet"
      className={cn("block overflow-visible", className)}
      aria-hidden="true"
    >
      <g transform={`translate(${box.first.x} ${box.first.y})`}>
        <path d={tomorrow.letters} />
        {tomorrow.head && <path d={tomorrow.head} />}
        <g className="word-strike" {...strikeMotion}>
          <path d={tomorrow.gap} className="fill-board" />
          <path d={tomorrow.strike} className="fill-stop" />
        </g>
      </g>
      <g transform={`translate(${box.second.x} ${box.second.y})`}>
        <path d={today.letters} className="word-today" />
        <path d={today.head ?? today.under} className="word-topline" />
      </g>
    </svg>
  );
}
