import { planFromTexts } from "@/lib/intakeEvents";
import { cn } from "@/lib/utils";

/**
 * What KalNahi has heard, read and written so far, word by word. It is gone as soon as the tasks are saved, and they say
 * the same. A phone has less room: there the details of the steps are left out, and the next action makes way for the
 * message. Screen readers hear the progress above it and the finished tasks, not every new word.
 */
export function PlanSoFar({ texts }: { texts: Record<string, string> }) {
  const tasks = planFromTexts(texts);
  const facts = Object.entries(texts).flatMap(([key, value]) => (key.startsWith("fact.") && value ? [[key.slice(5), value] as const] : []));
  if (!texts.heard && !texts.paper && facts.length === 0 && tasks.length === 0) return null;

  return (
    <div className="mt-6 space-y-5" aria-hidden="true">
      {texts.heard && (
        <p className="rise">
          <span className="font-semibold">KalNahi heard:</span> {texts.heard}
        </p>
      )}
      {(facts.length > 0 || texts.paper) && (
        <div className="rise">
          <p className="font-semibold">What the paper says</p>
          {facts.length > 0 && (
            <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-4">
              {facts.map(([label, value]) => (
                <div key={label} className="rise contents">
                  <dt className="text-ink-2">{label}</dt>
                  <dd className="font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
          )}
          {texts.paper && <p className="mt-1">{texts.paper}</p>}
        </div>
      )}
      {tasks.map(({ title, steps, next, message }, i) => (
        <div key={i} className="rise border-l-8 border-t-8 border-ink pl-4 pt-3">
          <p className="text-xl font-bold">{title}</p>
          {steps.length > 0 && (
            <ol className="mt-2 list-decimal pl-6">
              {steps.map((step, n) => (
                <li key={n}>
                  {step.title}
                  {step.detail && <span className="block text-ink-2 max-sm:hidden">{step.detail}</span>}
                </li>
              ))}
            </ol>
          )}
          {next && (
            <p className={cn("mt-3", message && "max-sm:hidden")}>
              <span className="mr-2 bg-board px-1.5 py-0.5 font-bold">Next</span>
              {next}
            </p>
          )}
          {message && <p className="mt-3 whitespace-pre-line rounded-md bg-wash px-4 py-3">{message}</p>}
        </div>
      ))}
    </div>
  );
}
