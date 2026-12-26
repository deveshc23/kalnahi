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

/** A fixed line as the person reads it, and as the other side hears it. */
export async function fixedLineForBoth(
  translate: SarvamAdapterSuite["translate"],
  languages: { language: SupportedLanguage; repLanguage: SupportedLanguage },
  script: (language: SupportedLanguage) => string,
  mustKeep: ReadonlyArray<string | null> = []
): Promise<{ shown: string; spoken: string; translatedText: string | null }> {
  const { language, repLanguage } = languages;
  const shown = await fixedLine(translate, language, script, mustKeep);
  const spoken = repLanguage === language ? shown : await fixedLine(translate, repLanguage, script, mustKeep);
  return { shown, spoken, translatedText: spoken === shown ? null : spoken };
}

/** One line of a relayed call, translated by Mayura. Null when there is no translation to show. */
export async function relayLine(
  translate: SarvamAdapterSuite["translate"],
  line: { text: string; source: SupportedLanguage | "auto"; target: SupportedLanguage }
): Promise<string | null> {
  if (line.source === line.target) return null;
  try {
    const translated = await translate.translateText({
      text: line.text,
      sourceLanguage: line.source,
      targetLanguage: line.target,
      mode: "modern-colloquial",
    });
    return translated && translated !== line.text ? translated : null;
  } catch {
    // The call goes on in the original language.
    return null;
  }
}
