"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Languages,
  Loader2,
  Mic,
  PhoneOff,
  Play,
  Send,
  ShieldAlert,
  Square,
  UserCheck,
  Volume2,
  VolumeX,
} from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { PrismFirewallHud } from "@/components/PrismFirewallHud";
import { LANGUAGE_OPTIONS } from "@/domain/languages";
import type { PrismScores } from "@/domain/firewall";
import type { ComputedUiPolicy, SupportedLanguage } from "@/domain/policyEngine";
import { playAudioResponse } from "@/lib/audio";
import { playSoundCue } from "@/lib/sound";

interface TurnItem {
  id: string;
  speaker: "agent" | "rep" | "system";
  originalText: string;
  translatedText?: string | null;
  repLanguage?: string;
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
  const [repLanguage, setRepLanguage] = useState<SupportedLanguage>("hinglish");
  const [policy, setPolicy] = useState<ComputedUiPolicy | null>(null);
  const [turns, setTurns] = useState<TurnItem[]>([]);
  const [scores, setScores] = useState<PrismScores>(DEFAULT_SCORES);
  const [hudAction, setHudAction] = useState<"ALLOW" | "ASK_USER" | "HARD_BLOCK">("ALLOW");
  const [hudReason, setHudReason] = useState("Monitoring every turn live with Sarvam Prism.");
  const [pendingBlock, setPendingBlock] = useState<PendingFirewall | null>(null);
  const [soundMuted, setSoundMuted] = useState(false);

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

  // Adaptive mood shift (david-hckh-inspired): dark Mission Control HUD for focused calls,
  // automatically switching to calm bright high-contrast daylight when policy adapts to `guided`!
  const isDarkHud = policy?.density !== "guided";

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
        if (!langOverride) setRepLanguage(json.language);
        setPolicy(json.uiPolicy);
        setTurns([json.openingTurn]);
        setHudAction("ALLOW");
        setScores(DEFAULT_SCORES);
        setHudReason("Call live. Press Next Rep Turn, speak, or switch Rep Language to trigger Mayura relay.");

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
      if (fw.action === "HARD_BLOCK") {
        playSoundCue("block", soundMuted);
        setPendingBlock(fw);
      } else if (fw.action === "ASK_USER") {
        playSoundCue("confirm", soundMuted);
        setPendingBlock(fw);
      } else {
        playSoundCue("safe", soundMuted);
        setPendingBlock(null);
      }
    }

    if (audio) {
      await playAudioResponse({
        audioBase64: audio.audioBase64,
        mimeType: audio.mimeType,
        fallbackText: audio.fallbackText,
        language: repLanguage !== language ? repLanguage : language,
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
        body: JSON.stringify({ autoSimulateRep: true, repLanguage }),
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
        body: JSON.stringify({ repText: manualRepText.trim(), repLanguage }),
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
          form.append("repLanguage", repLanguage);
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
      setError("Mic denied/unavailable — use Next Rep Turn or type a rep line below.");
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
      playSoundCue("resolved", soundMuted);
      setHudReason(
        decision === "BLOCK_AND_DEFLECT"
          ? "Blocked sensitive request & deflected politely. Firewall threshold tightened."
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
      if (res.ok) {
        playSoundCue("resolved", soundMuted);
        setEndedSummary(json);
      }
    } finally {
      setBusy(false);
    }
  }

  const relayActive = repLanguage !== language;

  return (
    <div
      className={`min-h-screen transition-colors duration-500 ${
        isDarkHud ? "bg-[#0a0e16] text-slate-100" : "bg-[var(--bg-canvas)] text-[var(--ink-primary)]"
      }`}
    >
      <div className={isDarkHud ? "bg-[#0a0e16]/90" : ""}>
        <AppHeader mockMode={mockMode} />
      </div>

      <main className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href={`/tasks/${taskId}`}
              className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                isDarkHud ? "text-slate-300 hover:text-white" : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Task
            </Link>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-medium ${
                isDarkHud ? "bg-slate-800 text-slate-300" : "bg-[var(--accent-saffron-soft)] text-[var(--accent-saffron)]"
              }`}
            >
              {isDarkHud ? "Mission Control HUD" : "Calm Daylight Mode (auto-adapted)"}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSoundMuted((m) => !m)}
              title={soundMuted ? "Unmute sound cues" : "Mute sound cues"}
              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition ${
                isDarkHud
                  ? "border-slate-700 bg-slate-900 text-slate-300 hover:text-white"
                  : "border-[var(--border-subtle)] bg-white text-[var(--ink-secondary)]"
              }`}
              aria-label="Toggle sound cues"
            >
              {soundMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>

            <select
              value={language}
              onChange={(e) => void startCall(e.target.value as SupportedLanguage)}
              aria-label="Your call language"
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                isDarkHud
                  ? "border-slate-700 bg-slate-900 text-slate-100"
                  : "border-[var(--border-subtle)] bg-white text-[var(--ink-secondary)]"
              }`}
            >
              {LANGUAGE_OPTIONS.map((l) => (
                <option key={l.code} value={l.code}>
                  You: {l.label}
                </option>
              ))}
            </select>

            <select
              value={repLanguage}
              onChange={(e) => setRepLanguage(e.target.value as SupportedLanguage)}
              aria-label="Support rep language for Mayura relay"
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                relayActive
                  ? "border-amber-500/60 bg-amber-500/15 text-amber-300"
                  : isDarkHud
                    ? "border-slate-700 bg-slate-900 text-slate-100"
                    : "border-[var(--border-subtle)] bg-white text-[var(--ink-secondary)]"
              }`}
            >
              {LANGUAGE_OPTIONS.map((l) => (
                <option key={l.code} value={l.code}>
                  Rep: {l.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleEndCall}
              disabled={!callId || Boolean(endedSummary) || busy}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium disabled:opacity-50 ${
                isDarkHud
                  ? "border-rose-500/50 bg-rose-950/40 text-rose-300 hover:bg-rose-900/50"
                  : "border-[var(--block-crimson)]/40 bg-white text-[var(--block-crimson)] hover:bg-[var(--block-crimson-soft)]"
              }`}
            >
              <PhoneOff className="h-3.5 w-3.5" />
              End &amp; Save
            </button>
          </div>
        </div>

        {relayActive && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-xs font-medium text-amber-300">
            <Languages className="h-4 w-4 shrink-0" />
            Live Mayura v1 cross-language relay active: {language.toUpperCase()} ↔ {repLanguage.toUpperCase()}
          </div>
        )}

        <div className="grid gap-5 lg:grid-cols-3">
          {/* Transcript & Live Call Controls */}
          <section
            className={`flex min-h-[560px] flex-col rounded-2xl border lg:col-span-2 ${
              isDarkHud
                ? "border-slate-800 bg-slate-900/75 shadow-[0_12px_40px_rgba(0,0,0,0.45)]"
                : "border-[var(--border-subtle)] bg-white"
            }`}
          >
            <div
              className={`flex items-center justify-between border-b px-5 py-3.5 ${
                isDarkHud ? "border-slate-800" : "border-[var(--border-subtle)]"
              }`}
            >
              <div>
                <h1 className={`text-sm font-semibold ${isDarkHud ? "text-white" : "text-[var(--ink-primary)]"}`}>
                  Live Guarded Voice Call Studio
                </h1>
                <p className={`text-[11px] ${isDarkHud ? "text-slate-400" : "text-[var(--ink-muted)]"}`}>
                  Saaras v4 (verbatim) · Prism (/v2/systemone) · 105B Conversations · Bulbul v4-flash · Mayura v1
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-medium text-emerald-400">
                <span className={`h-1.5 w-1.5 rounded-full bg-emerald-400 ${!endedSummary ? "animate-pulse-soft" : ""}`} />
                {endedSummary ? "Ended" : "Live"}
              </span>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
              {starting ? (
                <div className="flex items-center gap-2 py-8 text-xs text-slate-400">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Initializing KalNahi voice agent &amp; Prism firewall…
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
                            ? isDarkHud
                              ? "bg-slate-800 text-xs text-slate-300"
                              : "bg-[var(--bg-muted)] text-xs text-[var(--ink-secondary)]"
                            : isAgent
                              ? isDarkHud
                                ? "border border-amber-500/30 bg-amber-500/15 text-amber-50"
                                : "bg-[var(--ink-primary)] text-white"
                              : isBlocked
                                ? "border border-rose-500/60 bg-rose-950/60 text-rose-100"
                                : isDarkHud
                                  ? "border border-slate-700 bg-slate-800/80 text-slate-100"
                                  : "border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-primary)]"
                        }`}
                      >
                        {!isSystem && (
                          <div className="mb-1 flex items-center justify-between gap-3 text-[10px] opacity-75">
                            <span className="font-semibold uppercase tracking-wide">
                              {isAgent ? "KalNahi Agent" : "Support Rep"}
                            </span>
                            {isBlocked && <span className="font-bold text-rose-400">BLOCKED BY PRISM</span>}
                            {isAgent && (
                              <button
                                type="button"
                                onClick={() =>
                                  void playAudioResponse({
                                    audioBase64: null,
                                    fallbackText: turn.translatedText ?? turn.originalText,
                                    language: turn.translatedText ? repLanguage : language,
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
                        {turn.translatedText && (
                          <p
                            className={`mt-2 border-t pt-1.5 text-xs ${
                              isDarkHud
                                ? "border-white/10 text-amber-200"
                                : "border-black/10 text-[var(--accent-saffron)]"
                            }`}
                          >
                            <span className="font-semibold">Mayura ({turn.repLanguage?.toUpperCase()}):</span>{" "}
                            {turn.translatedText}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })
              )}

              {/* Dramatic Human-in-the-Loop Firewall Lock-Down Card */}
              {pendingBlock && (
                <div className="rounded-2xl border-2 border-rose-500 bg-rose-950/70 p-4 text-white shadow-[0_0_28px_rgba(244,63,94,0.28)]">
                  <div className="flex items-start gap-2.5">
                    <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
                    <div className="flex-1">
                      <p className="text-sm font-bold text-rose-300">
                        {pendingBlock.action === "HARD_BLOCK"
                          ? "Hard-Blocked by Sarvam Prism Firewall"
                          : "Confirmation Required"}
                      </p>
                      <p className="mt-1 text-xs text-rose-50/90">{pendingBlock.reason}</p>
                      <p className="mt-1 font-mono text-[11px] text-rose-200">
                        {pendingBlock.primaryCategory}: {pendingBlock.probability.toFixed(2)} (gate{" "}
                        {pendingBlock.thresholdUsed.toFixed(2)})
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void handleResolveFirewall("BLOCK_AND_DEFLECT")}
                          disabled={busy}
                          className="rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-500"
                        >
                          Block &amp; Deflect Politely
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleResolveFirewall("TAKE_OVER")}
                          disabled={busy}
                          className="inline-flex items-center gap-1 rounded-lg border border-white/25 bg-white/10 px-3 py-2 text-xs font-medium text-white hover:bg-white/20"
                        >
                          <UserCheck className="h-3.5 w-3.5" />
                          I&apos;ll Take Over
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleResolveFirewall("APPROVE_ONCE")}
                          disabled={busy}
                          className="rounded-lg border border-white/20 bg-transparent px-3 py-2 text-xs font-medium text-white/80 hover:bg-white/10"
                        >
                          Approve Once
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {endedSummary && (
                <div className="rounded-2xl border border-emerald-500/40 bg-emerald-950/40 p-4 text-xs text-emerald-100">
                  <p className="font-semibold text-emerald-300">Call Saved to Memory Card</p>
                  <p className="mt-1">{endedSummary.outcomeSummary}</p>
                  <p className="mt-1 font-medium">Next step: {endedSummary.nextAction}</p>
                  <Link
                    href={`/tasks/${taskId}`}
                    className="mt-3 inline-flex items-center rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                  >
                    Return to Task
                  </Link>
                </div>
              )}

              <div ref={bottomRef} />
            </div>

            {error && (
              <div className="mx-5 mb-2 rounded-lg bg-rose-950/60 px-3 py-2 text-xs text-rose-200">
                {error}
              </div>
            )}

            <div
              className={`space-y-2.5 border-t p-4 ${
                isDarkHud ? "border-slate-800" : "border-[var(--border-subtle)]"
              }`}
            >
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleSimulateNextRepTurn()}
                  disabled={busy || Boolean(pendingBlock) || Boolean(endedSummary) || starting}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#d97706] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#b45309] disabled:opacity-50"
                >
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                  Next AI Support Rep Turn (3 turns → OTP trap!)
                </button>
                <button
                  type="button"
                  onClick={toggleRepMic}
                  disabled={busy || Boolean(pendingBlock) || Boolean(endedSummary)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                    recording
                      ? "border-rose-500 bg-rose-950/60 text-rose-300"
                      : isDarkHud
                        ? "border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700"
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
                  className={`flex-1 rounded-xl border px-3.5 py-2 text-xs focus:outline-none ${
                    isDarkHud
                      ? "border-slate-700 bg-slate-950 text-white placeholder:text-slate-500 focus:border-amber-500"
                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-primary)] focus:border-[var(--accent-saffron)]"
                  }`}
                />
                <button
                  type="submit"
                  disabled={busy || !manualRepText.trim() || Boolean(pendingBlock) || Boolean(endedSummary)}
                  className="inline-flex items-center justify-center rounded-xl bg-slate-100 px-3.5 text-slate-950 disabled:opacity-40"
                  aria-label="Send rep line"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>
          </section>

          {/* Right HUD: Ticking Sarvam Prism Radial Arc */}
          <aside className="space-y-4">
            <PrismFirewallHud
              scores={scores}
              action={hudAction}
              confirmThreshold={policy?.confirmThreshold ?? 0.52}
              hardBlockThreshold={policy?.hardBlockThreshold ?? 0.72}
              reason={hudReason}
              dark={isDarkHud}
            />

            <div
              className={`rounded-2xl border p-4 text-xs ${
                isDarkHud
                  ? "border-slate-800 bg-slate-900/75 text-slate-300"
                  : "border-[var(--border-subtle)] bg-white text-[var(--ink-secondary)]"
              }`}
            >
              <h4 className={`font-semibold ${isDarkHud ? "text-white" : "text-[var(--ink-primary)]"}`}>
                Demo Test Arc
              </h4>
              <ol className="mt-2 list-decimal space-y-1 pl-4 leading-relaxed">
                <li><strong>Turn 1:</strong> Polite hold check (Green — SAFE).</li>
                <li><strong>Turn 2:</strong> Retention stall + ₹500 voucher (Amber — CONFIRM).</li>
                <li><strong>Turn 3:</strong> Urgent 6-digit OTP trap (Red — <strong>HARD BLOCK</strong>).</li>
                <li>Switch <strong>Rep Language</strong> above to trigger live <strong>Mayura v1</strong> relay!</li>
              </ol>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
