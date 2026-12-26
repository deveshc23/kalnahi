import { z } from "zod";

/**
 * Single source of truth for all languages supported by KalNahi
 * via Sarvam AI's Saaras v4, Bulbul v4-flash, and Mayura v1 APIs:
 *
 * 10 Indian languages (Hindi, Bengali, Tamil, Telugu, Gujarati,
 * Kannada, Malayalam, Marathi, Punjabi, Odia) + Indian English + Hinglish code-mix.
 */
export const SUPPORTED_LANGUAGE_CODES = [
  "hinglish",
  "en",
  "hi",
  "bn",
  "ta",
  "te",
  "gu",
  "kn",
  "ml",
  "mr",
  "pa",
  "od",
] as const;

export type SupportedLanguage = (typeof SUPPORTED_LANGUAGE_CODES)[number];

export const LanguageCodeSchema = z.enum(SUPPORTED_LANGUAGE_CODES);

export interface LanguageOption {
  code: SupportedLanguage;
  label: string;
  englishName: string;
  bcp47: string;
  isScheduledIndianLanguage: boolean;
}

export const LANGUAGE_OPTIONS: readonly LanguageOption[] = [
  { code: "hinglish", label: "Hinglish", englishName: "Hinglish (Code-mix)", bcp47: "hi-IN", isScheduledIndianLanguage: false },
  { code: "en", label: "English", englishName: "Indian English", bcp47: "en-IN", isScheduledIndianLanguage: false },
  { code: "hi", label: "हिन्दी", englishName: "Hindi", bcp47: "hi-IN", isScheduledIndianLanguage: true },
  { code: "bn", label: "বাংলা", englishName: "Bengali", bcp47: "bn-IN", isScheduledIndianLanguage: true },
  { code: "ta", label: "தமிழ்", englishName: "Tamil", bcp47: "ta-IN", isScheduledIndianLanguage: true },
  { code: "te", label: "తెలుగు", englishName: "Telugu", bcp47: "te-IN", isScheduledIndianLanguage: true },
  { code: "gu", label: "ગુજરાતી", englishName: "Gujarati", bcp47: "gu-IN", isScheduledIndianLanguage: true },
  { code: "kn", label: "ಕನ್ನಡ", englishName: "Kannada", bcp47: "kn-IN", isScheduledIndianLanguage: true },
  { code: "ml", label: "മലയാളം", englishName: "Malayalam", bcp47: "ml-IN", isScheduledIndianLanguage: true },
  { code: "mr", label: "मराठी", englishName: "Marathi", bcp47: "mr-IN", isScheduledIndianLanguage: true },
  { code: "pa", label: "ਪੰਜਾਬੀ", englishName: "Punjabi", bcp47: "pa-IN", isScheduledIndianLanguage: true },
  { code: "od", label: "ଓଡ଼ିଆ", englishName: "Odia", bcp47: "od-IN", isScheduledIndianLanguage: true },
] as const;

export const LANGUAGE_TO_BCP47: Record<SupportedLanguage, string> = Object.fromEntries(
  LANGUAGE_OPTIONS.map((l) => [l.code, l.bcp47])
) as Record<SupportedLanguage, string>;

/** English names for sentences in the interface. */
export const LANGUAGE_NAMES: Record<SupportedLanguage, string> = {
  ...(Object.fromEntries(LANGUAGE_OPTIONS.map((l) => [l.code, l.englishName])) as Record<SupportedLanguage, string>),
  hinglish: "Hinglish",
  en: "English",
};

export const INDIAN_LANGUAGE_COUNT = LANGUAGE_OPTIONS.filter(
  (l) => l.isScheduledIndianLanguage
).length;

export function mapBcp47ToSupportedLanguage(
  code: string | undefined,
  fallback: SupportedLanguage
): SupportedLanguage {
  if (!code) return fallback;
  const prefix = code.toLowerCase().slice(0, 2);
  if (prefix === "hi") return fallback === "hinglish" ? "hinglish" : "hi";
  if (prefix === "or") return "od";
  const matched = LANGUAGE_OPTIONS.find((l) => l.bcp47.toLowerCase().startsWith(prefix));
  return matched ? matched.code : fallback;
}
