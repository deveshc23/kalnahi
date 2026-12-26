import { AlertTriangle } from "lucide-react";
import { Notice } from "@/components/ui/Notice";
import { percent } from "@/domain/plainLanguage";
import { parseJson, type TaskDocument } from "./types";

/** Below this, KalNahi says it isn't sure instead of presenting a guess as fact. */
const CLEAR_ENOUGH = 0.7;

/** What to call a document in a sentence. */
export function documentNoun(docType: string): "bill" | "notice" | "receipt" | "document" {
  if (docType === "bill" || docType === "medical") return "bill";
  if (docType === "notice" || docType === "receipt") return docType;
  return "document";
}

export function DocumentPanel({ doc }: { doc: TaskDocument }) {
  const facts = Object.entries(parseJson<Record<string, unknown>>(doc.extractedJson, {})).filter(
    ([, value]) => value !== null && value !== ""
  );
  const flags = parseJson<string[]>(doc.redFlagsJson, []);
  const unsure = doc.ocrConfidence < CLEAR_ENOUGH;

  return (
    <div className="space-y-6">
      {unsure && (
        <Notice tone="ask">
          <strong className="font-bold">Some of this was hard to read.</strong> Check these details against the paper. If
          they&apos;re wrong, add a clearer photo or say what the bill is about in a voice note.
        </Notice>
      )}

      <p className="max-w-prose text-lg">{doc.plainSummary}</p>

      {flags.length > 0 && (
        <div className="border-l-8 border-stop pl-5">
          <h3 className="text-lg">Check before you pay</h3>
          <ul className="mt-2 space-y-2">
            {flags.map((flag) => (
              <li key={flag} className="flex gap-3">
                <AlertTriangle className="mt-1 size-5 shrink-0 text-stop" aria-hidden="true" />
                {flag}
              </li>
            ))}
          </ul>
        </div>
      )}

      {facts.length > 0 && (
        <dl className="border-t border-rule">
          {facts.map(([name, value]) => (
            <div key={name} className="flex flex-wrap justify-between gap-x-6 border-b border-rule py-2.5">
              <dt className="text-ink-2">{name}</dt>
              <dd className="text-right font-semibold">{String(value)}</dd>
            </div>
          ))}
        </dl>
      )}

      <p className="text-sm text-ink-2">
        Read from {doc.fileNameSanitized}, {percent(doc.ocrConfidence)} sure. The file itself wasn&apos;t kept.
      </p>
    </div>
  );
}
