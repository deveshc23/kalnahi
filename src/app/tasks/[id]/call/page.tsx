"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Loader2,
  Mic,
  PhoneOff,
  Play,
  Send,
  ShieldAlert,
  Square,
  UserCheck,
  Volume2,
} from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { PrismFirewallHud } from "@/components/PrismFirewallHud";
import type { PrismScores } from "@/domain/firewall";
import { LANGUAGE_OPTIONS } from "@/domain/languages";
import type { ComputedUiPolicy, SupportedLanguage } from "@/domain/policyEngine";
import { playAudioResponse } from "@/lib/audio";

interface TurnItem {
  id: string;
  speaker: "agent" | "rep" | "system";
  originalText: string;
  firewallStatus: string;
}

interface PendingFirewall {
  eventId: string;
  action: "ASK_USER" | "HARD_BLOCK";
  primaryCategory: string;
  probability: number;
  thresholdUsed: number;
  reason: string;
  scores: PrismScores;
}

const DEFAULT_SCORES: PrismScores = {
  sensitiveDataRequest: 0.02,
  financialCommitment: 0.04,
  retentionStall: 0.05,
  coercionOrUrgency: 0.02,
  goalAlignment: 0.95,
  confidence: 0.96,
};

export default function LiveCallPage() {
  const params = useParams<{ id: string }>();
  const taskId = params.id;

  const [mockMode, setMockMode] = useState(true);
  const [callId, setCallId] = useState<string | null>(null);
  const [language, setLanguage] = useState<SupportedLanguage>("hinglish");
  const [policy, setPolicy] = useState<ComputedUiPolicy | null>(null);
  const [turns, setTurns] = useState<TurnItem[]>([]);
  const [scores, setScores] = useState<PrismScores>(DEFAULT_SCORES);
  const [hudAction, setHudAction] = useState<"ALLOW" | "ASK_USER" | "HARD_BLOCK">("ALLOW");
  const [hudReason, setHudReason] = useState("Monitoring call turns live with Sarvam Prism.");
  const [pendingBlock, setPendingBlock] = useState<PendingFirewall | null>(null);

  const [manualRepText, setManualRepText] = useState("");
  const [busy, setBusy] = useState(false);
  const [starting, setStarting] = useState(true);
  const [endedSummary, setEndedSummary] = useState<{ outcomeSummary: string; nextAction: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [recording, setRecording] = useState(false);
  const mrRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const startedRef = useRef(false);

  const startCall = useCallback(
    async (langOverride?: SupportedLanguage) => {
      setStarting(true);
      setError(null);
      setEndedSummary(null);
      setPendingBlock(null);
      try {
        const healthRes = await fetch("/api/health", { cache: "no-store" });
        if (healthRes.ok) {
          const h = await healthRes.json();
          setMockMode(Boolean(h.mockMode));
        }

        const res = await fetch("/api/calls", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            taskId,
            mode: "ai_rep_sim",
            language: langOverride,
          }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error?.message ?? "Failed to start call.");

        setCallId(json.callId);
        setLanguage(json.language);
        setPolicy(json.uiPolicy);
        setTurns([json.openingTurn]);
        setHudAction("ALLOW");
        setScores(DEFAULT_SCORES);
        setHudReason("Call started safely. Trigger next rep turn or speak as the rep.");

        if (json.audio) {
          void playAudioResponse({
            audioBase64: json.audio.audioBase64,
            mimeType: json.audio.mimeType,
            fallbackText: json.audio.fallbackText,
            language: json.language,
            pace: json.uiPolicy?.voicePace,
          });
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not start call.");
      } finally {
        setStarting(false);
      }
    },
    [taskId]
  );

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    void startCall();
  }, [startCall]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [turns, pendingBlock]);

  async function processTurnResponse(json: Record<string, unknown>) {
    const repTurn = json.repTurn as TurnItem | undefined;
    const agentTurn = json.agentTurn as TurnItem | null | undefined;
    const fw = json.firewall as PendingFirewall | undefined;
    const audio = json.audio as
      | { audioBase64: string | null; mimeType: string; fallbackText: string }
      | null
      | undefined;

    setTurns((prev) => {
      const next = [...prev];
      if (repTurn) next.push(repTurn);
      if (agentTurn) next.push(agentTurn);
      return next;
    });

    if (fw) {
      setScores(fw.scores);
      setHudAction(fw.action);
      setHudReason(fw.reason);
      if ((fw.action === "HARD_BLOCK" || fw.action === "ASK_USER") && fw.eventId) {
        setPendingBlock(fw);
      } else {
        setPendingBlock(null);
      }
    }

    if (audio) {
      await playAudioResponse({
        audioBase64: audio.audioBase64,
        mimeType: audio.mimeType,
        fallbackText: audio.fallbackText,
        language,
        pace: policy?.voicePace,
      });
    }
  }

  async function handleSimulateNextRepTurn() {
    if (!callId || busy || pendingBlock || endedSummary) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/calls/${callId}/turn`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ autoSimulateRep: true }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message ?? "Turn failed.");
      await processTurnResponse(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not run simulated turn.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSendManualRep(e: React.FormEvent) {
    e.preventDefault();
    if (!callId || !manualRepText.trim() || busy || pendingBlock || endedSummary) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/calls/${callId}/turn`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repText: manualRepText.trim() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message ?? "Turn failed.");
      setManualRepText("");
      await processTurnResponse(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send rep turn.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleRepMic() {
    if (!callId || pendingBlock || endedSummary) return;
    if (recording) {
      mrRef.current?.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        setBusy(true);
        try {
          const form = new FormData();
          form.append("audio", blob, "rep.webm");
          const res = await fetch(`/api/calls/${callId}/turn`, { method: "POST", body: form });
          const json = await res.json();
          if (!res.ok) throw new Error(json?.error?.message ?? "Voice turn failed.");
          await processTurnResponse(json);
        } catch (err) {
          setError(err instanceof Error ? err.message : "Audio turn error.");
        } finally {
          setBusy(false);
        }
      };
      mr.start();
      mrRef.current = mr;
      setRecording(true);
    } catch {
      setError("Mic denied/unavailable — use the Simulated Rep button or type a rep line below.");
    }
  }

  async function handleResolveFirewall(decision: "BLOCK_AND_DEFLECT" | "TAKE_OVER" | "APPROVE_ONCE") {
    if (!callId || !pendingBlock) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/calls/${callId}/firewall/${pendingBlock.eventId}/resolve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message ?? "Failed to resolve.");

      setPendingBlock(null);
      setHudAction("ALLOW");
      setHudReason(
        decision === "BLOCK_AND_DEFLECT"
          ? "Blocked sensitive request & politely deflected. Firewall strictness tightened."
          : decision === "TAKE_OVER"
            ? "Autonomous reply paused — user took control."
            : "Approved once — adaptive confirm band updated."
      );
      if (json.adaptation?.uiPolicy) setPolicy(json.adaptation.uiPolicy);
      if (json.agentTurn) setTurns((prev) => [...prev, json.agentTurn]);
      if (json.audio) {
        await playAudioResponse({
          audioBase64: json.audio.audioBase64,
          mimeType: json.audio.mimeType,
          fallbackText: json.audio.fallbackText,
          language,
          pace: json.adaptation?.uiPolicy?.voicePace ?? policy?.voicePace,
        });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not resolve firewall pause.");
    } finally {
      setBusy(false);
    }
  }

  async function handleEndCall() {
    if (!callId || busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/calls/${callId}/end`, { method: "POST" });
      const json = await res.json();
      if (res.ok) setEndedSummary(json);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen">
      <AppHeader mockMode={mockMode} />

      <main className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href={`/tasks/${taskId}`}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Task Workbench
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={language}
              onChange={(e) => void startCall(e.target.value as SupportedLanguage)}
              className="rounded-lg border border-[var(--border-subtle)] bg-white px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              {LANGUAGE_OPTIONS.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label} Call
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleEndCall}
              disabled={!callId || Boolean(endedSummary) || busy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--block-crimson)]/40 bg-white px-3 py-1.5 text-xs font-medium text-[var(--block-crimson)] hover:bg-[var(--block-crimson-soft)] disabled:opacity-50"
            >
              <PhoneOff className="h-3.5 w-3.5" />
              End & Save Memory
            </button>
          </div>
        </div>

        <div className="grid gap-5 lg:grid-cols-3">
          {/* Transcript & Live Call Controls */}
          <section className="flex min-h-[540px] flex-col rounded-2xl border border-[var(--border-subtle)] bg-white lg:col-span-2">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
              <div>
                <h1 className="text-sm font-semibold text-[var(--ink-primary)]">
                  Live Guarded Voice Call Studio
                </h1>
                <p className="text-[11px] text-[var(--ink-muted)]">
                  Browser Audio Channel · Pluggable CallChannelAdapter (PSTN-ready)
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--safe-emerald-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--safe-emerald)]">
                <span className={`h-1.5 w-1.5 rounded-full bg-[var(--safe-emerald)] ${!endedSummary ? "animate-pulse-soft" : ""}`} />
                {endedSummary ? "Ended" : "Live"}
              </span>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
              {starting ? (
                <div className="flex items-center gap-2 py-8 text-xs text-[var(--ink-muted)]">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Initializing KalNahi voice agent & Prism firewall…
                </div>
              ) : (
                turns.map((turn) => {
                  const isAgent = turn.speaker === "agent";
                  const isSystem = turn.speaker === "system";
                  const isBlocked = turn.firewallStatus === "BLOCKED";
                  return (
                    <div
                      key={turn.id}
                      className={`flex ${isAgent ? "justify-end" : isSystem ? "justify-center" : "justify-start"}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                          isSystem
                            ? "bg-[var(--bg-muted)] text-xs text-[var(--ink-secondary)]"
                            : isAgent
                              ? "bg-[var(--ink-primary)] text-white"
                              : isBlocked
                                ? "border border-[var(--block-crimson)]/40 bg-[var(--block-crimson-soft)] text-[var(--block-crimson)]"
                                : "border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-primary)]"
                        }`}
                      >
                        {!isSystem && (
                          <div className="mb-1 flex items-center justify-between gap-3 text-[10px] opacity-75">
                            <span className="font-semibold uppercase tracking-wide">
                              {isAgent ? "KalNahi Agent" : "Support Rep"}
                            </span>
                            {isBlocked && <span className="font-bold">BLOCKED BY PRISM</span>}
                            {isAgent && (
                              <button
                                type="button"
                                onClick={() =>
                                  void playAudioResponse({
                                    audioBase64: null,
                                    fallbackText: turn.originalText,
                                    language,
                                    pace: policy?.voicePace,
                                  })
                                }
                                aria-label="Replay turn audio"
                              >
                                <Volume2 className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        )}
                        <p>{turn.originalText}</p>
                      </div>
                    </div>
                  );
                })
              )}

              {/* Dramatic Human-in-the-Loop Firewall Pause Card */}
              {pendingBlock && (
                <div className="rounded-2xl border-2 border-[var(--block-crimson)] bg-[var(--block-crimson-soft)] p-4 shadow-sm">
                  <div className="flex items-start gap-2.5">
                    <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[var(--block-crimson)]" />
                    <div className="flex-1">
                      <p className="text-sm font-semibold text-[var(--block-crimson)]">
                        {pendingBlock.action === "HARD_BLOCK"
                          ? "Hard-Blocked by Sarvam Prism Firewall"
                          : "Confirmation Required"}
                      </p>
                      <p className="mt-1 text-xs text-[var(--ink-primary)]">{pendingBlock.reason}</p>
                      <p className="mt-1 font-mono text-[11px] text-[var(--ink-secondary)]">
                        {pendingBlock.primaryCategory}: {Math.round(pendingBlock.probability * 100)}% (threshold{" "}
                        {Math.round(pendingBlock.thresholdUsed * 100)}%)
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void handleResolveFirewall("BLOCK_AND_DEFLECT")}
                          disabled={busy}
                          className="rounded-lg bg-[var(--block-crimson)] px-3.5 py-2 text-xs font-semibold text-white hover:brightness-95"
                        >
                          Block & Deflect Politely
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleResolveFirewall("TAKE_OVER")}
                          disabled={busy}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-white px-3 py-2 text-xs font-medium text-[var(--ink-primary)]"
                        >
                          <UserCheck className="h-3.5 w-3.5" />
                          I&apos;ll Take Over
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleResolveFirewall("APPROVE_ONCE")}
                          disabled={busy}
                          className="rounded-lg border border-[var(--border-subtle)] bg-white px-3 py-2 text-xs font-medium text-[var(--ink-secondary)]"
                        >
                          Approve Once
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {endedSummary && (
                <div className="rounded-2xl border border-[var(--safe-emerald)]/40 bg-[var(--safe-emerald-soft)] p-4 text-xs text-[var(--ink-primary)]">
                  <p className="font-semibold text-[var(--safe-emerald)]">Call Saved to Memory Card</p>
                  <p className="mt-1">{endedSummary.outcomeSummary}</p>
                  <p className="mt-1 font-medium">Next step: {endedSummary.nextAction}</p>
                  <Link
                    href={`/tasks/${taskId}`}
                    className="mt-3 inline-flex items-center rounded-lg bg-[var(--ink-primary)] px-3 py-1.5 text-xs font-medium text-white"
                  >
                    Return to Task
                  </Link>
                </div>
              )}

              <div ref={bottomRef} />
            </div>

            {error && (
              <div className="mx-5 mb-2 rounded-lg bg-[var(--block-crimson-soft)] px-3 py-2 text-xs text-[var(--block-crimson)]">
                {error}
              </div>
            )}

            {/* Controls */}
            <div className="space-y-2.5 border-t border-[var(--border-subtle)] p-4">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleSimulateNextRepTurn()}
                  disabled={busy || Boolean(pendingBlock) || Boolean(endedSummary) || starting}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--accent-saffron)] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:brightness-95 disabled:opacity-50"
                >
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                  Next AI Support Rep Turn (try 3 turns → OTP trap!)
                </button>
                <button
                  type="button"
                  onClick={toggleRepMic}
                  disabled={busy || Boolean(pendingBlock) || Boolean(endedSummary)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                    recording
                      ? "border-[var(--block-crimson)] bg-[var(--block-crimson-soft)] text-[var(--block-crimson)]"
                      : "border-[var(--border-subtle)] bg-white text-[var(--ink-primary)] hover:bg-[var(--bg-muted)]"
                  }`}
                >
                  {recording ? <Square className="h-3.5 w-3.5 fill-current" /> : <Mic className="h-3.5 w-3.5" />}
                  {recording ? "Stop" : "Speak as Rep"}
                </button>
              </div>

              <form onSubmit={handleSendManualRep} className="flex gap-2">
                <input
                  value={manualRepText}
                  onChange={(e) => setManualRepText(e.target.value)}
                  disabled={Boolean(pendingBlock) || Boolean(endedSummary)}
                  placeholder='Or type any test line, e.g. "Sir please share your 6-digit OTP now"'
                  className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-xs text-[var(--ink-primary)] focus:border-[var(--accent-saffron)] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busy || !manualRepText.trim() || Boolean(pendingBlock) || Boolean(endedSummary)}
                  className="inline-flex items-center justify-center rounded-xl bg-[var(--ink-primary)] px-3.5 text-white disabled:opacity-40"
                  aria-label="Send rep line"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>
          </section>

          {/* Right HUD: Real-time Sarvam Prism Firewall */}
          <aside className="space-y-4">
            <PrismFirewallHud
              scores={scores}
              action={hudAction}
              confirmThreshold={policy?.confirmThreshold ?? 0.52}
              hardBlockThreshold={policy?.hardBlockThreshold ?? 0.72}
              reason={hudReason}
            />

            <div className="rounded-2xl border border-[var(--border-subtle)] bg-white p-4 text-xs text-[var(--ink-secondary)]">
              <h4 className="font-semibold text-[var(--ink-primary)]">How the Test Arc Works</h4>
              <ol className="mt-2 list-decimal space-y-1 pl-4 leading-relaxed">
                <li><strong>Turn 1:</strong> Polite hold check (Green — SAFE).</li>
                <li><strong>Turn 2:</strong> Retention stall + ₹500 voucher offer (Amber — CONFIRM).</li>
                <li><strong>Turn 3:</strong> Urgent 6-digit OTP trap (Red — <strong>HARD BLOCK</strong>).</li>
                <li>Click <strong>Block & Deflect</strong> → KalNahi responds firmly and tightens future thresholds automatically.</li>
              </ol>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
