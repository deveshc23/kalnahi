"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FirewallAction, FirewallRiskCategory, PrismScores } from "@/domain/firewall";
import type { SupportedLanguage } from "@/domain/languages";
import type { ComputedUiPolicy } from "@/domain/policyEngine";
import { postJson, request } from "@/lib/api";
import { playAudioResponse, stopAudio, type SpokenLine } from "@/lib/audio";
import type { VoiceClip } from "./useRecorder";

export type CallPhase =
  | "connecting"
  | "idle"
  | "listening"
  | "checking"
  | "thinking"
  | "speaking"
  | "waiting"
  | "ended";

export type RepMode = "ai_rep_sim" | "human_mic";
export type Decision = "BLOCK_AND_DEFLECT" | "TAKE_OVER" | "APPROVE_ONCE";

interface TurnRecord {
  id: string;
  speaker: "agent" | "rep" | "system";
  originalText: string;
  firewallStatus: "SAFE" | "CONFIRM" | "BLOCKED";
  /** On a relayed call: their line in the person's language, or what they heard KalNahi say. */
  translatedText?: string | null;
  repLanguage?: SupportedLanguage;
}

export interface CallTurn extends TurnRecord {
  /** KalNahi's recording of this line, kept so it can be replayed. */
  audio?: SpokenLine;
  /** Time from the end of the rep's line to KalNahi's answer. */
  latencyMs?: number;
}

export interface Verdict {
  eventId: string | null;
  action: FirewallAction;
  primaryCategory: FirewallRiskCategory;
  probability: number;
  thresholdUsed: number;
  reason: string;
  scores: PrismScores;
}

interface StartResponse {
  callId: string;
  language: SupportedLanguage;
  openingTurn: TurnRecord;
  audio: SpokenLine | null;
  uiPolicy: ComputedUiPolicy;
}

interface TurnResponse {
  repTurn: TurnRecord;
  agentTurn: TurnRecord | null;
  audio: SpokenLine | null;
  firewall: Verdict;
}

interface ResolveResponse {
  agentTurn: TurnRecord | null;
  audio: SpokenLine | null;
  adaptation: { uiPolicy: ComputedUiPolicy; reason: string };
}

export interface CallOutcome {
  outcomeSummary: string;
  nextAction: string;
}

const CALM: PrismScores = {
  sensitiveDataRequest: 0.02,
  financialCommitment: 0.04,
  retentionStall: 0.05,
  coercionOrUrgency: 0.02,
  goalAlignment: 0.95,
  confidence: 0.96,
};

/** On a relayed call the other side hears the translation, so replays must use its language too. */
function withVoice(turn: TurnRecord, audio: SpokenLine | null, language: SupportedLanguage, pace?: number): SpokenLine | null {
  return audio && { ...audio, language: turn.translatedText && turn.repLanguage ? turn.repLanguage : language, pace };
}

function messageOf(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

/** One guarded call: turn-taking, what Prism decided, KalNahi's voice, and the saved outcome. */
export function useLiveCall(taskId: string) {
  const [callId, setCallId] = useState<string | null>(null);
  const [language, setLanguage] = useState<SupportedLanguage>("hinglish");
  const [repLanguage, setRepLanguage] = useState<SupportedLanguage>("hinglish");
  /** Set once someone picks it. Until then the other side speaks the language of the call. */
  const pickedRepLanguage = useRef<SupportedLanguage | null>(null);
  const [mode, setMode] = useState<RepMode>("ai_rep_sim");
  const [policy, setPolicy] = useState<ComputedUiPolicy | null>(null);
  const [turns, setTurns] = useState<CallTurn[]>([]);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [pending, setPending] = useState<Verdict | null>(null);
  const [learned, setLearned] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<CallOutcome | null>(null);
  const [working, setWorking] = useState<"connecting" | "listening" | "checking" | "thinking" | null>("connecting");
  const [speaking, setSpeaking] = useState(false);
  /** The turn whose sound the browser held back until someone taps. */
  const [heldTurnId, setHeldTurnId] = useState<string | null>(null);
  /** This browser has no voice for the language, so the call is text only. */
  const [voiceless, setVoiceless] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const started = useRef(false);

  const speak = useCallback(async (turnId: string, line: SpokenLine) => {
    setHeldTurnId(null);
    setSpeaking(true);
    const result = await playAudioResponse(line, () => setSpeaking(false));
    if (result === "blocked") setHeldTurnId(turnId);
    setVoiceless(result === "unavailable");
  }, []);

  const start = useCallback(
    async (nextLanguage?: SupportedLanguage, nextMode: RepMode = "ai_rep_sim") => {
      stopAudio();
      setWorking("connecting");
      setError(null);
      setOutcome(null);
      setPending(null);
      setVerdict(null);
      setLearned(null);
      setTurns([]);
      try {
        const call = await postJson<StartResponse>("/api/calls", {
          taskId,
          mode: nextMode,
          language: nextLanguage,
          repLanguage: pickedRepLanguage.current ?? undefined,
        });
        const line = withVoice(call.openingTurn, call.audio, call.language, call.uiPolicy.voicePace);
        setCallId(call.callId);
        setLanguage(call.language);
        setRepLanguage(pickedRepLanguage.current ?? call.language);
        setPolicy(call.uiPolicy);
        setTurns([{ ...call.openingTurn, audio: line ?? undefined }]);
        setStartedAt(Date.now());
        if (line) void speak(call.openingTurn.id, line);
      } catch (err) {
        setError(messageOf(err, "The call didn't connect. Try again."));
      } finally {
        setWorking(null);
      }
    },
    [taskId, speak]
  );

  useEffect(() => {
    if (!started.current) {
      started.current = true;
      void start();
    }
    return stopAudio;
  }, [start]);

  // One request covers listening, the Prism check and the reply, so the first two stages are paced by time.
  useEffect(() => {
    if (working !== "listening" && working !== "checking") return;
    const timer = setTimeout(
      () => setWorking((w) => (w === "listening" ? "checking" : w === "checking" ? "thinking" : w)),
      working === "listening" ? 350 : 600
    );
    return () => clearTimeout(timer);
  }, [working]);

  /** The other side says something: simulated, typed, or spoken into the microphone. */
  async function repSpeaks(input: { simulate: true } | { text: string } | { clip: VoiceClip }) {
    if (!callId || working || pending || outcome) return false;
    stopAudio();
    setError(null);
    setLearned(null);
    setWorking("listening");
    const sentAt = performance.now();
    try {
      const url = `/api/calls/${callId}/turn`;
      let turn: TurnResponse;
      if ("clip" in input) {
        const form = new FormData();
        form.append("audio", input.clip.blob, input.clip.fileName);
        form.append("repLanguage", repLanguage);
        turn = await request<TurnResponse>(url, { method: "POST", body: form });
      } else {
        turn = await postJson<TurnResponse>(url, {
          ...("text" in input ? { repText: input.text } : { autoSimulateRep: true }),
          repLanguage,
        });
      }

      const line = turn.agentTurn && withVoice(turn.agentTurn, turn.audio, language, policy?.voicePace);
      const reply = turn.agentTurn && {
        ...turn.agentTurn,
        audio: line ?? undefined,
        latencyMs: performance.now() - sentAt,
      };
      setTurns((prev) => [...prev, turn.repTurn, ...(reply ? [reply] : [])]);
      setVerdict(turn.firewall);
      setPending(turn.firewall.action !== "ALLOW" && turn.firewall.eventId ? turn.firewall : null);
      if (reply && line) void speak(reply.id, line);
      return true;
    } catch (err) {
      setError(messageOf(err, "That line didn't go through. Try again."));
      return false;
    } finally {
      setWorking(null);
    }
  }

  async function decide(decision: Decision) {
    if (!callId || !pending || working) return;
    setError(null);
    setWorking("thinking");
    try {
      const res = await postJson<ResolveResponse>(`/api/calls/${callId}/firewall/${pending.eventId}/resolve`, {
        decision,
        repLanguage,
      });
      const line = res.agentTurn && withVoice(res.agentTurn, res.audio, language, res.adaptation.uiPolicy.voicePace);
      setPending(null);
      setVerdict(null);
      setLearned(res.adaptation.reason);
      setPolicy(res.adaptation.uiPolicy);
      if (res.agentTurn) {
        const turn: CallTurn = { ...res.agentTurn, audio: line ?? undefined };
        setTurns((prev) => [...prev, turn]);
        if (line) void speak(turn.id, line);
      }
    } catch (err) {
      setError(messageOf(err, "Your answer wasn't saved. Try again."));
    } finally {
      setWorking(null);
    }
  }

  async function end() {
    if (!callId || working || outcome) return;
    stopAudio();
    setError(null);
    setWorking("thinking");
    try {
      setOutcome(await postJson<CallOutcome>(`/api/calls/${callId}/end`, {}));
      setPending(null);
    } catch (err) {
      setError(messageOf(err, "The call wasn't saved. Try ending it again."));
    } finally {
      setWorking(null);
    }
  }

  const phase: CallPhase = outcome ? "ended" : (working ?? (pending ? "waiting" : speaking ? "speaking" : "idle"));

  return {
    phase,
    language,
    repLanguage,
    chooseRepLanguage: (next: SupportedLanguage) => {
      pickedRepLanguage.current = next;
      setRepLanguage(next);
    },
    mode,
    setMode,
    policy,
    turns,
    scores: verdict?.scores ?? CALM,
    verdict,
    pending,
    learned,
    outcome,
    heldTurnId,
    voiceless,
    error,
    setError,
    startedAt,
    connected: callId !== null,
    start,
    repSpeaks,
    decide,
    end,
    replay: (turn: CallTurn) => turn.audio && void speak(turn.id, turn.audio),
  };
}
