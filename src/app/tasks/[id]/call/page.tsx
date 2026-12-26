"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, PhoneOff } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { CallControls } from "@/components/call/CallControls";
import { CallTranscript } from "@/components/call/CallTranscript";
import { DecisionPanel } from "@/components/call/DecisionPanel";
import { PhoneLine } from "@/components/call/PhoneLine";
import { PrismPlate } from "@/components/call/PrismPlate";
import type { TaskDetail } from "@/components/tasks/types";
import { button } from "@/components/ui/button";
import { LanguageSelect } from "@/components/ui/LanguageSelect";
import { Notice } from "@/components/ui/Notice";
import { otherSideName } from "@/domain/callScripts";
import { LANGUAGE_NAMES, type SupportedLanguage } from "@/domain/languages";
import { useAdaptivePolicy } from "@/hooks/useAdaptivePolicy";
import { useLiveCall, type CallTurn, type RepMode } from "@/hooks/useLiveCall";
import { formatClock } from "@/hooks/useRecorder";
import { request } from "@/lib/api";
import { cn, formatInr } from "@/lib/utils";

/** By now the simulated rep has given a ticket number, so there is nothing left to ask. */
const REP_LINES_BEFORE_WRAP_UP = 4;
const SCRIPTED_LANGUAGES: readonly SupportedLanguage[] = ["hinglish", "hi", "en"];

export default function CallPage() {
  const { id: taskId } = useParams<{ id: string }>();
  const [detail, setDetail] = useState<TaskDetail | null>(null);
  const [mockMode, setMockMode] = useState<boolean | null>(null);
  const [nextLanguage, setNextLanguage] = useState<SupportedLanguage | null>(null);
  const call = useLiveCall(taskId);

  useEffect(() => {
    void request<TaskDetail>(`/api/tasks/${taskId}`).then(setDetail).catch(() => setDetail(null));
    void request<{ mockMode: boolean }>("/api/health").then((h) => setMockMode(h.mockMode)).catch(() => undefined);
  }, [taskId]);

  useAdaptivePolicy(call.policy ?? detail?.uiPolicy);

  const task = detail?.task;
  const otherSide = otherSideName(task?.vendorName) ?? "the support rep";
  // Nobody is really phoned, and the page says so the whole time.
  const playedBy = call.mode === "human_mic" ? "You play" : mockMode ? "A script plays" : "An AI plays";
  const about = [task?.referenceId, task?.amountInr ? formatInr(task.amountInr) : null].filter(Boolean).join(", ");
  const lastTurn = call.turns.at(-1);
  const repLines = call.turns.filter((t) => t.speaker === "rep").length;
  const held = call.pending ? (call.pending.action === "HARD_BLOCK" ? "stop" : "ask") : null;
  const ended = call.phase === "ended";
  // On a phone, a pending decision gets the whole screen: the cut line, their words, and the choice.
  const makeRoom = held !== null;
  const working = call.phase === "listening" || call.phase === "checking" || call.phase === "thinking";
  const busy = working || call.phase === "connecting";

  function changeLanguage(language: SupportedLanguage) {
    if (repLines > 0 && !ended) setNextLanguage(language);
    else void call.start(language, call.mode);
  }

  return (
    <div className="flex h-svh flex-col">
      <AppHeader mockMode={mockMode} slim />

      <main className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col px-4 sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
          <Link
            href={`/tasks/${taskId}`}
            className="inline-flex min-h-11 items-center gap-2 font-semibold hover:underline hover:underline-offset-4"
          >
            <ArrowLeft className="size-5" aria-hidden="true" />
            <span className="sm:hidden">Task</span>
            <span className="max-sm:hidden">Back to the task</span>
          </Link>
          <div className="flex gap-2">
            {!ended && (
              <button
                type="button"
                onClick={() => void call.end()}
                disabled={!call.connected || working}
                className={button("quiet")}
              >
                <PhoneOff className="size-5" aria-hidden="true" />
                End call
              </button>
            )}
          </div>
        </div>

        <div className="mt-1">
          <h1 className={cn("text-2xl sm:text-3xl", makeRoom && "max-lg:sr-only")}>
            Practice call{task && ` with ${otherSide}`}
          </h1>
          <p className="sm:mt-1">
            {makeRoom && <span className="font-semibold lg:hidden">Practice call. </span>}
            {task && (
              <span className="font-semibold">
                {playedBy} {otherSide}.{" "}
              </span>
            )}
            <span className={cn("text-ink-2", makeRoom && "max-lg:hidden")}>
              {about && <span className="max-sm:hidden">About {about}. </span>}
              {call.startedAt && <CallClock since={call.startedAt} running={!ended} />}
            </span>
          </p>
        </div>

        {nextLanguage && (
          <Notice tone="ask" className="mt-4">
            <p>Switching to {LANGUAGE_NAMES[nextLanguage]} starts the call again from the beginning.</p>
            <div className="mt-3 flex flex-wrap gap-3">
              <button
                type="button"
                className={button("primary")}
                onClick={() => {
                  void call.start(nextLanguage, call.mode);
                  setNextLanguage(null);
                }}
              >
                Start again
              </button>
              <button type="button" className={button("quiet", "md", "bg-paper")} onClick={() => setNextLanguage(null)}>
                Keep this call
              </button>
            </div>
          </Notice>
        )}

        <div className="mt-1 sm:mt-3">
          <PhoneLine
            phase={call.phase}
            held={held}
            otherSide={otherSide}
            relaying={call.repLanguage !== call.language}
            hidePickersOnPhone={makeRoom}
            kalnahiSpeaks={
              <LanguageSelect
                label="Language KalNahi speaks for you"
                value={call.language}
                disabled={busy || held !== null}
                onChange={changeLanguage}
              />
            }
            otherSideSpeaks={
              <LanguageSelect
                label={`Language ${otherSide} speaks`}
                value={call.repLanguage}
                disabled={busy || held !== null || ended}
                onChange={call.chooseRepLanguage}
              />
            }
          />
        </div>

        <div className="mt-1 flex min-h-0 flex-1 flex-col gap-x-10 gap-y-3 sm:mt-2 sm:gap-y-4 lg:grid lg:grid-cols-[7fr_4fr]">
          <div className="shrink-0 lg:order-2 lg:pb-6">
            <PrismPlate
              scores={call.scores}
              action={call.verdict?.action ?? "ALLOW"}
              reason={
                (ended ? summarise(call.turns) : call.verdict?.reason) ??
                call.learned ??
                "Every line they say is scored here before KalNahi answers."
              }
              confirmThreshold={call.policy?.confirmThreshold ?? detail?.uiPolicy.confirmThreshold ?? 0.48}
              hardBlockThreshold={call.policy?.hardBlockThreshold ?? detail?.uiPolicy.hardBlockThreshold ?? 0.72}
              ended={ended}
            />
          </div>

          <div className="flex min-h-0 min-w-0 flex-1 flex-col lg:order-1">
            <CallTranscript
              turns={call.turns}
              language={call.language}
              otherSide={otherSide}
              waitingFor={call.phase === "connecting" ? "agent" : working ? (call.phase === "thinking" ? "agent" : "rep") : null}
              heldTurnId={call.heldTurnId}
              onReplay={call.replay}
            />

            <div className="shrink-0 border-t border-rule py-3 sm:py-4">
              {call.error && (
                <Notice tone="stop" className="mb-4">
                  <p>{call.error}</p>
                  {!call.connected && (
                    <button type="button" onClick={() => void call.start()} className={button("text")}>
                      Call again
                    </button>
                  )}
                </Notice>
              )}

              {call.outcome ? (
                <section className="on-plate rounded-lg bg-plate p-6 text-plate-ink" aria-labelledby="outcome-title">
                  <h2 id="outcome-title" className="text-2xl">
                    {repLines > 0 ? "Now you know what to say." : "The call is over."}
                  </h2>
                  <p className="mt-2">{call.outcome.outcomeSummary}</p>
                  <p className="mt-2 font-semibold">Next: {call.outcome.nextAction}</p>
                  <div className="mt-5 flex flex-wrap gap-3">
                    <Link href={`/tasks/${taskId}`} className={button("onStop")}>
                      Back to the task
                    </Link>
                    <button
                      type="button"
                      onClick={() => void call.start(call.language, call.mode)}
                      className={button("quiet", "md", "bg-plate-2 text-white hover:bg-ink-2")}
                    >
                      Practise again
                    </button>
                  </div>
                </section>
              ) : call.pending ? (
                <DecisionPanel
                  key={call.pending.eventId}
                  verdict={call.pending}
                  utterance={[lastTurn?.originalText, lastTurn?.translatedText].filter(Boolean).join(" ")}
                  busy={working}
                  onDecide={(decision) => void call.decide(decision)}
                />
              ) : (
                <CallControls
                  mode={call.mode}
                  onModeChange={call.setMode}
                  otherSide={otherSide}
                  disabled={!call.connected || busy}
                  wrapUp={repLines >= REP_LINES_BEFORE_WRAP_UP}
                  onSimulate={() => void call.repSpeaks({ simulate: true })}
                  onText={(text) => call.repSpeaks({ text })}
                  onClip={(clip) => void call.repSpeaks({ clip })}
                  onMicUnavailable={() =>
                    call.setError("KalNahi can't use the microphone. Allow it in your browser, or type the rep's line instead.")
                  }
                  onEnd={() => void call.end()}
                />
              )}

              {!call.outcome && !call.pending && (call.voiceless || (mockMode && demoNote(call.mode, [call.language, call.repLanguage]))) && (
                <p className="mt-3 text-sm text-ink-2">
                  {call.voiceless && "This browser has no voice for this language, so read along above. "}
                  {mockMode && demoNote(call.mode, [call.language, call.repLanguage])}
                </p>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

/** What the scripted demo can't do, said where it matters. */
function demoNote(mode: RepMode, languages: SupportedLanguage[]): string | null {
  if (mode === "human_mic") {
    return "The demo can't hear you, so the microphone uses a sample line. Typed lines go through the same OTP and PIN rules as a live call.";
  }
  const unscripted = [...new Set(languages)].filter((l) => !SCRIPTED_LANGUAGES.includes(l));
  if (unscripted.length === 0) return null;
  return `The demo is scripted in Hinglish, Hindi and English. Live calls use ${unscripted.map((l) => LANGUAGE_NAMES[l]).join(" and ")}.`;
}

function summarise(turns: CallTurn[]): string {
  const count = (status: CallTurn["firewallStatus"]) => turns.filter((t) => t.firewallStatus === status).length;
  const stopped = count("BLOCKED");
  const asked = count("CONFIRM");
  if (stopped + asked === 0) return "Prism checked every line and found nothing risky.";
  return `Prism checked every line. It stopped ${stopped} and asked you about ${asked}.`;
}

function CallClock({ since, running }: { since: number; running: boolean }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!running) return;
    const tick = () => setSeconds(Math.floor((Date.now() - since) / 1000));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [since, running]);
  return (
    <span className="tnum" role="timer" aria-label="Call length">
      {formatClock(seconds)}
    </span>
  );
}
