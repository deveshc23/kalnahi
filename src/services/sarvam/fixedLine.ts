import type { SupportedLanguage } from "@/domain/languages";
import type { SarvamAdapterSuite } from "./types";

/** Languages the call scripts are written in. */
const WRITTEN: ReadonlySet<SupportedLanguage> = new Set<SupportedLanguage>(["hi", "en", "hinglish"]);

/**
 * KalNahi's fixed lines, the greeting and the refusals, in the language of the call.
 * Mayura translates them for languages that have no written script. If it can't, or if it
 * drops a detail such as the reference number, KalNahi says the Hinglish line instead of going quiet.
 */
export async function fixedLine(
  translate: SarvamAdapterSuite["translate"],
  language: SupportedLanguage,
  script: (language: SupportedLanguage) => string,
  mustKeep: ReadonlyArray<string | null> = []
): Promise<string> {
  if (WRITTEN.has(language)) return script(language);
  const english = script("en");
  try {
    const translated = await translate.translateText({
      text: english,
      sourceLanguage: "en",
      targetLanguage: language,
      mode: "modern-colloquial",
    });
    const complete = mustKeep.every((detail) => !detail || translated.includes(detail));
    if (translated && translated !== english && complete) return translated;
  } catch {
    // A refusal must never wait on a translation.
  }
  return script(language);
}
