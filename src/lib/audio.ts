"use client";

import { LANGUAGE_TO_BCP47, type SupportedLanguage } from "@/domain/languages";

export interface SpokenLine {
  audioBase64: string | null;
  mimeType?: string;
  fallbackText: string;
  language?: string;
  pace?: number;
}

/** `blocked` means the browser wants a tap first; `unavailable` means there is no voice to play. */
export type PlayResult = "playing" | "blocked" | "unavailable";

let stopCurrent: (() => void) | null = null;

/** Only one voice at a time: starting a new line always stops the one before it. */
export function stopAudio(): void {
  stopCurrent?.();
  stopCurrent = null;
}

/**
 * Plays the WAV from Sarvam Bulbul. In simulation mode there is no recording,
 * so the browser's own voice reads the text instead. `onEnd` fires once, however it ends.
 */
export async function playAudioResponse(line: SpokenLine, onEnd?: () => void): Promise<PlayResult> {
  if (typeof window === "undefined") return "unavailable";
  stopAudio();

  let ended = false;
  const finish = () => {
    if (ended) return;
    ended = true;
    onEnd?.();
  };

  if (line.audioBase64) {
    const audio = new Audio(`data:${line.mimeType ?? "audio/wav"};base64,${line.audioBase64}`);
    audio.onended = finish;
    stopCurrent = () => {
      audio.pause();
      finish();
    };
    try {
      await audio.play();
      return "playing";
    } catch (err) {
      if (err instanceof DOMException && err.name === "NotAllowedError") {
        finish();
        return "blocked";
      }
      if (ended) return "unavailable";
      // The recording could not be decoded, so fall through to the browser voice.
    }
  }
  return speakWithBrowserVoice(line, finish);
}

function speakWithBrowserVoice(line: SpokenLine, finish: () => void): Promise<PlayResult> {
  if (!("speechSynthesis" in window) || !line.fallbackText.trim()) {
    finish();
    return Promise.resolve("unavailable");
  }

  return new Promise((resolve) => {
    const language = (line.language ?? "en") as SupportedLanguage;
    const utterance = new SpeechSynthesisUtterance(line.fallbackText);
    utterance.lang = language === "hinglish" ? "en-IN" : (LANGUAGE_TO_BCP47[language] ?? "en-IN");
    utterance.rate = Math.max(0.7, Math.min(1.3, line.pace ?? 1));

    // Some browsers have no voices installed and never report back.
    const silence = setTimeout(() => {
      resolve("unavailable");
      finish();
    }, 1500);
    utterance.onstart = () => {
      clearTimeout(silence);
      resolve("playing");
    };
    utterance.onend = () => {
      clearTimeout(silence);
      resolve("playing");
      finish();
    };
    utterance.onerror = (e) => {
      clearTimeout(silence);
      resolve(e.error === "not-allowed" ? "blocked" : "unavailable");
      finish();
    };

    stopCurrent = () => window.speechSynthesis.cancel();
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  });
}
