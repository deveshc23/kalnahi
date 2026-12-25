"use client";

import { LANGUAGE_TO_BCP47, type SupportedLanguage } from "@/domain/languages";

/**
 * Plays base64 WAV returned by Sarvam Bulbul v4-flash,
 * falling back gracefully to browser Web Speech API when in MOCK_MODE.
 */
export async function playAudioResponse(params: {
  audioBase64: string | null;
  mimeType?: string;
  fallbackText: string;
  language?: string;
  pace?: number;
}): Promise<boolean> {
  if (typeof window === "undefined") return false;

  if (params.audioBase64) {
    try {
      const audio = new Audio(`data:${params.mimeType ?? "audio/wav"};base64,${params.audioBase64}`);
      await audio.play();
      return true;
    } catch {
      // Autoplay blocked or decoding issue — fall through to speech synthesis
    }
  }

  if ("speechSynthesis" in window && params.fallbackText.trim()) {
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(params.fallbackText);
      const langKey = (params.language ?? "en") as SupportedLanguage;
      utterance.lang =
        langKey === "hinglish" ? "en-IN" : (LANGUAGE_TO_BCP47[langKey] ?? "en-IN");
      utterance.rate = Math.max(0.7, Math.min(1.3, params.pace ?? 1.0));
      window.speechSynthesis.speak(utterance);
      return true;
    } catch {
      return false;
    }
  }

  return false;
}
