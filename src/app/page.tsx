"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AdaptationTrace } from "@/components/adaptive/AdaptationTrace";
import { AppFooter } from "@/components/AppFooter";
import { AppHeader } from "@/components/AppHeader";
import { TomorrowToday } from "@/components/brand/TomorrowToday";
import { IntakeComposer, type IntakeResult } from "@/components/intake/IntakeComposer";
import { TaskBoard } from "@/components/tasks/TaskBoard";
import type { Workspace } from "@/components/tasks/types";
import { button } from "@/components/ui/button";
import { Notice } from "@/components/ui/Notice";
import type { SupportedLanguage } from "@/domain/languages";
import { useAdaptivePolicy, withTransition } from "@/hooks/useAdaptivePolicy";
import { request } from "@/lib/api";

export default function WorkspacePage() {
  const [data, setData] = useState<Workspace | null>(null);
  const [language, setLanguage] = useState<SupportedLanguage>("hinglish");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [note, setNote] = useState<{ tone: "done" | "ask"; text: string } | null>(null);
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

  async function handleCreated(result: IntakeResult) {
    const next = await request<Workspace>("/api/workspace").catch(() => null);
    if (next) withTransition(() => setData(next));
    const count = result.tasks.length;
    setNote({
      tone: "done",
      text:
        count === 1
          ? "It's ready. The plan, the message and the call are waiting below."
          : `That was ${count} tasks in one, so KalNahi split them${result.links.length > 0 ? " and kept them linked" : ""}.`,
    });
    tasksRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function loadSamples() {
    try {
      await request("/api/session/seed", { method: "POST" });
      await load();
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "The samples didn't load. Try again.");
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
          <div className="mx-auto grid max-w-6xl gap-x-12 gap-y-7 px-4 py-8 sm:px-6 lg:grid-cols-[5fr_7fr] lg:items-center lg:py-12">
            <div>
              <TomorrowToday language={language} direction="stack" className="hidden h-[19rem] w-full lg:block" />
              <TomorrowToday language={language} direction="row" className="h-24 w-full sm:h-32 lg:hidden" />
              <h1 id="promise" className="mt-6 text-2xl lg:mt-8">
                Not tomorrow. Today.
              </h1>
              <p className="mt-2 max-w-[34ch] text-lg">
                KalNahi reads the paperwork, writes the message and makes the call. It never gives out your OTP.
              </p>
            </div>
            <IntakeComposer
              language={language}
              onLanguageChange={setLanguage}
              mockMode={data?.mockMode ?? true}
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
              <TaskBoard data={data} onSilent={(text) => setNote({ tone: "ask", text })} />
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
