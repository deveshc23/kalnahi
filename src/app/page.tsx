"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AdaptationTrace } from "@/components/adaptive/AdaptationTrace";
import { AppFooter } from "@/components/AppFooter";
import { AppHeader } from "@/components/AppHeader";
import { TomorrowToday } from "@/components/brand/TomorrowToday";
import { IntakeComposer } from "@/components/intake/IntakeComposer";
import { SampleTag } from "@/components/tasks/SampleTag";
import { TaskBoard } from "@/components/tasks/TaskBoard";
import type { Workspace } from "@/components/tasks/types";
import { button } from "@/components/ui/button";
import { Notice } from "@/components/ui/Notice";
import type { SupportedLanguage } from "@/domain/languages";
import { isSample } from "@/domain/samples";
import { useAdaptivePolicy, withTransition } from "@/hooks/useAdaptivePolicy";
import { request } from "@/lib/api";
import type { IntakeResult } from "@/lib/intakeEvents";

export default function WorkspacePage() {
  const [data, setData] = useState<Workspace | null>(null);
  const [language, setLanguage] = useState<SupportedLanguage>("hinglish");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [note, setNote] = useState<{ tone: "done" | "ask"; text: string } | null>(null);
  const [newIds, setNewIds] = useState<ReadonlySet<string>>(new Set());
  const tasksRef = useRef<HTMLElement | null>(null);

  useAdaptivePolicy(data?.uiPolicy);

  const load = useCallback(async () => {
    try {
      const next = await request<Workspace>("/api/workspace");
      setLoadError(null);
      setData(next);
      return next;
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Your tasks didn't load. Try again.");
      return null;
    }
  }, []);

  useEffect(() => {
    void load().then((next) => next && setLanguage(next.uiPolicy.preferredLanguage));
  }, [load]);

  function handleCreated(result: IntakeResult, next: Workspace) {
    setNewIds(new Set(result.tasks.map((t) => t.id)));
    withTransition(() => setData(next));
    const count = result.tasks.length;
    const outcome =
      count === 1
        ? "It's ready. The plan, the message and the practice call are waiting below."
        : `That was ${count} tasks in one, so KalNahi split them${result.links.length > 0 ? " and kept them linked" : ""}.`;
    const heard = result.transcribedText
      ? next.mockMode
        ? ` The demo can't hear you, so it used a sample note: "${result.transcribedText}"`
        : ` KalNahi heard: "${result.transcribedText}"`
      : "";
    setNote({ tone: "done", text: outcome + heard });
    tasksRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function loadSamples() {
    try {
      await request("/api/session/seed", { method: "POST" });
      setNote(null);
      await load();
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "The samples didn't load. Try again.");
    }
  }

  async function clearSamples() {
    try {
      await request("/api/session/seed", { method: "DELETE" });
      const next = await request<Workspace>("/api/workspace");
      withTransition(() => {
        setData(next);
        setNote({ tone: "done", text: "The samples are gone." });
      });
    } catch (err) {
      setNote({ tone: "ask", text: err instanceof Error ? err.message : "The samples are still here. Try again." });
    }
  }

  const openCount = data?.tasks.filter((t) => t.status !== "done").length ?? 0;

  return (
    <>
      <AppHeader
        mockMode={data?.mockMode ?? null}
        onSessionPurged={() => {
          setNote({ tone: "done", text: "Everything is erased. These are fresh sample tasks." });
          void load().then((next) => next && setLanguage(next.uiPolicy.preferredLanguage));
        }}
      />

      <main>
        <section className="bg-board" aria-labelledby="promise">
          <div className="mx-auto grid max-w-6xl grid-cols-1 gap-x-12 gap-y-7 px-4 py-8 sm:px-6 lg:grid-cols-[5fr_7fr] lg:items-center lg:py-10">
            <div className="lg:self-start">
              <TomorrowToday language={language} direction="stack" className="hidden h-[16.5rem] w-full lg:block" />
              <TomorrowToday language={language} direction="row" className="h-24 w-full sm:h-32 lg:hidden" />
              <h1 id="promise" className="mt-6 text-2xl">
                Not tomorrow. Today.
              </h1>
              <p className="mt-2 max-w-[34ch] text-lg">
                KalNahi reads the paperwork, writes the message and practises the call with you. It never gives out your OTP.
              </p>
            </div>
            <IntakeComposer
              language={language}
              onLanguageChange={setLanguage}
              paused={data?.paused ?? null}
              onCreated={handleCreated}
            />
          </div>
        </section>

        <section ref={tasksRef} aria-labelledby="tasks-title" className="mx-auto max-w-6xl scroll-mt-4 px-4 pt-10 sm:px-6">
          {note && (
            <Notice tone={note.tone} className="mb-6">
              {note.text}
            </Notice>
          )}

          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
            <h2 id="tasks-title" className="text-3xl">
              Your tasks
            </h2>
            {openCount > 0 && (
              <p className="text-ink-2">
                {openCount} open. The line on top fills in as you finish steps.
              </p>
            )}
          </div>
          {data?.tasks.some(isSample) && (
            <p className="mt-2 flex flex-wrap items-center gap-x-4">
              <span>
                Tasks marked <SampleTag /> are made up, so you can look around.
              </span>
              <button type="button" onClick={() => void clearSamples()} className={button("text")}>
                Clear the samples
              </button>
            </p>
          )}

          <div className="mt-6">
            {loadError ? (
              <Notice tone="stop">
                <p>{loadError}</p>
                <button type="button" onClick={() => void load()} className={button("text")}>
                  Try again
                </button>
              </Notice>
            ) : !data ? (
              <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-3" aria-label="Loading your tasks" role="status">
                {[0, 1, 2].map((n) => (
                  <div key={n} className="blink h-72 border-l-8 border-t-8 border-rule" />
                ))}
              </div>
            ) : data.tasks.length === 0 ? (
              <div className="border-l-8 border-t-8 border-rule py-10 pl-6">
                <p className="text-xl font-bold">Nothing is waiting.</p>
                <p className="mt-1 max-w-prose">
                  Tell KalNahi about one thing you&apos;ve been avoiding, or look around with three sample tasks.
                </p>
                <button type="button" onClick={() => void loadSamples()} className={button("quiet", "md", "mt-5")}>
                  Load the samples
                </button>
              </div>
            ) : (
              <TaskBoard data={data} newIds={newIds} onSilent={(text) => setNote({ tone: "ask", text })} />
            )}
          </div>

          {data && (
            <AdaptationTrace
              policy={data.uiPolicy}
              weights={data.weights}
              latestReason={data.recentFeedback[0]?.reason}
              className="mt-12"
            />
          )}
        </section>
      </main>

      <AppFooter />
    </>
  );
}
