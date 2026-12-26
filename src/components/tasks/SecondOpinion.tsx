"use client";

import { useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { button } from "@/components/ui/button";
import { Notice } from "@/components/ui/Notice";
import { percent } from "@/domain/plainLanguage";
import { postJson } from "@/lib/api";

interface Opinion {
  modelUsed: string;
  verdict: "agree" | "partial" | "additional_risk";
  confidenceScore: number;
  summary: string;
  additionalFlags: string[];
  recommendedAction: string;
}

interface OpinionResponse {
  audit: Opinion;
  mockMode: boolean;
}

/** Lives in the page, so the answer survives when the layout around it adapts. */
export function useSecondOpinion(taskId: string) {
  const [answer, setAnswer] = useState<OpinionResponse | null>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function ask() {
    setAsking(true);
    setError(null);
    try {
      setAnswer(await postJson<OpinionResponse>(`/api/tasks/${taskId}/second-opinion`, {}));
    } catch (err) {
      setError(err instanceof Error ? err.message : "The other model didn't answer. Try again.");
    } finally {
      setAsking(false);
    }
  }

  return { answer, asking, error, ask };
}

const VERDICTS: Record<Opinion["verdict"], string> = {
  agree: "It agrees.",
  partial: "It mostly agrees.",
  additional_risk: "It found more to check.",
};

interface SecondOpinionProps {
  state: ReturnType<typeof useSecondOpinion>;
  /** What is being checked: "bill", "notice", "task". */
  subject: string;
  heading: "h2" | "h3";
}

/** A different model, through Sarvam Token Factory, checks the same facts on its own. */
export function SecondOpinion({ state: { answer, asking, error, ask }, subject, heading: Heading }: SecondOpinionProps) {
  const opinion = answer?.audit;
  return (
    <section aria-labelledby="opinion-title">
      <Heading id="opinion-title" className="text-xl">
        Second opinion
      </Heading>
      <p className="mt-1 text-ink-2">A different AI model can check this {subject} on its own.</p>

      <div aria-live="polite">
        {opinion && (
          <div className="rise mt-4 space-y-3 border-l-8 border-ink pl-5">
            <p className="text-lg font-bold">{VERDICTS[opinion.verdict]}</p>
            <p className="max-w-prose">{opinion.summary}</p>
            {opinion.additionalFlags.length > 0 && (
              <ul className="space-y-2">
                {opinion.additionalFlags.map((flag) => (
                  <li key={flag} className="flex gap-3">
                    {opinion.verdict !== "agree" && (
                      <AlertTriangle className="mt-1 size-5 shrink-0 text-stop" aria-hidden="true" />
                    )}
                    {flag}
                  </li>
                ))}
              </ul>
            )}
            <p className="max-w-prose font-semibold">{opinion.recommendedAction}</p>
            <p className="text-sm text-ink-2">
              {opinion.modelUsed}, {percent(opinion.confidenceScore)} sure.
              {answer.mockMode && " This is a sample answer from the demo simulation."}
            </p>
          </div>
        )}
      </div>

      {error && (
        <Notice tone="stop" className="mt-4">
          {error}
        </Notice>
      )}

      <button type="button" onClick={() => void ask()} disabled={asking} className={button("quiet", "md", "mt-4")}>
        {asking && <Loader2 className="size-5 animate-spin" aria-hidden="true" />}
        {asking ? "Asking" : opinion ? "Ask again" : "Get a second opinion"}
      </button>
    </section>
  );
}
