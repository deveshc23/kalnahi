"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Circle,
  Clock,
  Copy,
  FileWarning,
  GitBranch,
  History,
  Mail,
  MessageCircle,
  PhoneCall,
  Save,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Volume2,
} from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { AdaptationPill } from "@/components/AdaptationPill";
import {
  AdaptationDiffToast,
  type AdaptationDiffPayload,
} from "@/components/AdaptationDiffToast";
import { LANGUAGE_OPTIONS } from "@/domain/languages";
import {
  computeUiPolicy,
  type ComputedUiPolicy,
  type PolicyWeights,
  type SupportedLanguage,
} from "@/domain/policyEngine";
import { formatInr, formatShortDate } from "@/lib/utils";
import { playAudioResponse } from "@/lib/audio";

interface TaskDetailPayload {
  task: {
    id: string;
    title: string;
    category: string;
    status: string;
    stakesScore: number;
    originalInputText: string;
    dueDate: string | null;
    vendorName: string | null;
    referenceId: string | null;
    amountInr: number | null;
    snoozeCount: number;
  };
  steps: Array<{
    id: string;
    stepOrder: number;
    title: string;
    descriptionPlain: string;
    isCompleted: number;
  }>;
  documents: Array<{
    id: string;
    fileNameSanitized: string;
    plainSummary: string;
    extractedJson: string;
    redFlagsJson: string;
    ocrConfidence: number;
  }>;
  drafts: Array<{
    id: string;
    channel: string;
    language: string;
    tone: string;
    subject: string | null;
    body: string;
    wasUserEdited: number;
  }>;
  memoryCard: {
    lastSummary: string;
    nextAction: string;
    spokenScript: string;
    spokenLanguage: string;
  } | null;
  links: Array<{
    id: string;
    relationType: string;
    sharedEntityJson: string;
    relatedTask: { id: string; title: string; status: string } | null;
  }>;
  vendorHistory?: {
    count: number;
    relatedTitles: string[];
    totalRedFlagsInSession: number;
  } | null;
  weights: PolicyWeights;
  uiPolicy: ComputedUiPolicy;
  recentFeedback: Array<{ reason: string }>;
}

export default function TaskDetailPage() {
  const params = useParams<{ id: string }>();
  const taskId = params.id;

  const [data, setData] = useState<TaskDetailPayload | null>(null);
  const [mockMode, setMockMode] = useState(true);
  const [loading, setLoading] = useState(true);
  const [draftBody, setDraftBody] = useState("");
  const [copied, setCopied] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [adaptDiff, setAdaptDiff] = useState<AdaptationDiffPayload | null>(null);
  const [draftLang, setDraftLang] = useState<SupportedLanguage>("hinglish");
  const [auditLoading, setAuditLoading] = useState(false);
  const [secondOpinion, setSecondOpinion] = useState<{
    modelUsed: string;
    verdict: "agree" | "partial" | "additional_risk";
    confidenceScore: number;
    summary: string;
    additionalFlags: string[];
    recommendedAction: string;
  } | null>(null);

  async function runSecondOpinion() {
    setAuditLoading(true);
    try {
      const res = await fetch(`/api/tasks/${taskId}/second-opinion`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        showToast(json?.error?.message ?? "Second opinion unavailable.");
        return;
      }
      setSecondOpinion(json.audit);
      showToast(`Verified by ${json.audit.modelUsed}`);
    } finally {
      setAuditLoading(false);
    }
  }

  const showAdaptDiff = (payload: AdaptationDiffPayload) => {
    setAdaptDiff(payload);
    setTimeout(() => {
      setAdaptDiff((curr) => (curr === payload ? null : curr));
    }, 6500);
  };

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const load = useCallback(async () => {
    try {
      const [taskRes, healthRes] = await Promise.all([
        fetch(`/api/tasks/${taskId}`, { cache: "no-store" }),
        fetch("/api/health", { cache: "no-store" }),
      ]);
      if (!taskRes.ok) throw new Error("Task not found.");
      const json = (await taskRes.json()) as TaskDetailPayload;
      setData(json);
      setDraftBody(json.drafts[0]?.body ?? "");
      setDraftLang((json.drafts[0]?.language as SupportedLanguage) ?? json.uiPolicy.preferredLanguage);
      if (healthRes.ok) {
        const h = await healthRes.json();
        setMockMode(Boolean(h.mockMode));
      }
    } finally {
      setLoading(false);
    }
  }, [taskId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggleStep(stepId: string, current: number) {
    await fetch(`/api/tasks/${taskId}/steps/${stepId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isCompleted: current !== 1 }),
    });
    await load();
  }

  async function sendFeedback(signalType: "thumbs_up" | "thumbs_down" | "simpler_requested") {
    const prevPolicy = data?.uiPolicy;
    const res = await fetch("/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ taskId, signalType }),
    });
    const json = await res.json();
    if (!res.ok) return;

    const before = json.before as PolicyWeights | undefined;
    const after = json.after as PolicyWeights | undefined;
    const nextPolicy =
      before && after && data
        ? computeUiPolicy(after, data.task.stakesScore)
        : (json.uiPolicy as ComputedUiPolicy | undefined);

    if (signalType === "simpler_requested" && before && after && nextPolicy) {
      // Auto re-read memory summary at the newly adapted calmer Bulbul pace!
      let spokePace: number | null = null;
      const speakRes = await fetch(`/api/tasks/${taskId}/speak`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isReplay: false }),
      });
      if (speakRes.ok) {
        const sj = await speakRes.json();
        spokePace = typeof sj.pace === "number" ? sj.pace : nextPolicy.voicePace;
        void playAudioResponse({
          audioBase64: sj.audioBase64,
          mimeType: sj.mimeType,
          fallbackText: sj.fallbackText,
          language: sj.language,
          pace: sj.pace,
        });
      }

      showAdaptDiff({
        title: "Adapted Live — Zero Settings Touched",
        reason: json.reason ?? "Shifted layout, voice pace & safety threshold automatically.",
        spokeAtPace: spokePace,
        metrics: [
          {
            label: "Simplicity",
            before: `${Math.round(before.simplicityPref * 100)}%`,
            after: `${Math.round(after.simplicityPref * 100)}%`,
            highlight: true,
          },
          {
            label: "Voice Pace",
            before: `${(prevPolicy?.voicePace ?? 0.98).toFixed(2)}×`,
            after: `${nextPolicy.voicePace.toFixed(2)}×`,
            highlight: true,
          },
          {
            label: "Layout",
            before: prevPolicy?.density ?? "balanced",
            after: nextPolicy.density,
            highlight: prevPolicy?.density !== nextPolicy.density,
          },
        ],
      });
    } else {
      showToast(json.reason ?? "Adaptation updated.");
    }

    await load();
  }

  async function handleSnooze() {
    const res = await fetch(`/api/tasks/${taskId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ snooze: true }),
    });
    if (res.ok) {
      showToast("Snoozed 1 day — KalNahi adapted future nudges smaller & calmer.");
      await load();
    }
  }

  async function handleSaveDraft() {
    const activeDraft = data?.drafts[0];
    if (!activeDraft) return;
    const res = await fetch(`/api/drafts/${activeDraft.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: draftBody }),
    });
    const json = await res.json();
    if (res.ok) {
      showToast(json.adaptation?.reason ?? "Draft saved.");
      await load();
    }
  }

  async function handleRegenerateDraft(lang: SupportedLanguage) {
    setDraftLang(lang);
    const activeDraft = data?.drafts[0];
    const res = await fetch(`/api/tasks/${taskId}/drafts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channel: activeDraft?.channel ?? "email", language: lang }),
    });
    if (res.ok) {
      showToast(`Generated fresh draft in ${lang.toUpperCase()} — learned language preference.`);
      await load();
    }
  }

  async function handleSpeak(isReplay = false) {
    const res = await fetch(`/api/tasks/${taskId}/speak`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isReplay }),
    });
    if (!res.ok) return;
    const json = await res.json();
    await playAudioResponse({
      audioBase64: json.audioBase64,
      mimeType: json.mimeType,
      fallbackText: json.fallbackText,
      language: json.language,
      pace: json.pace,
    });
    if (isReplay) {
      showToast("Audio replay logged — boosting calm spoken recaps.");
      await load();
    }
  }

  if (loading || !data) {
    return (
      <div className="min-h-screen">
        <AppHeader mockMode={mockMode} />
        <main className="mx-auto max-w-5xl px-4 py-12">
          <div className="h-64 animate-pulse rounded-2xl border border-[var(--border-subtle)] bg-white" />
        </main>
      </div>
    );
  }

  const doc = data.documents[0];
  const extractedFields = doc ? (JSON.parse(doc.extractedJson || "{}") as Record<string, string>) : {};
  const redFlags = doc ? (JSON.parse(doc.redFlagsJson || "[]") as string[]) : [];
  const activeDraft = data.drafts[0];

  return (
    <div
      className="adaptive-root min-h-screen"
      style={{ ["--font-scale" as string]: String(data.uiPolicy.fontScale) }}
    >
      <AppHeader mockMode={mockMode} />

      <main className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Workspace
          </Link>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSnooze}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--ink-muted)]"
            >
              <Clock className="h-3.5 w-3.5" />
              Snooze 1d
            </button>
            <Link
              href={`/tasks/${taskId}/call`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--ink-primary)] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#232934]"
            >
              <PhoneCall className="h-3.5 w-3.5" />
              Start Guarded Call
            </Link>
          </div>
        </div>

        {toast && (
          <div className="rounded-xl border border-[var(--safe-emerald)]/30 bg-[var(--safe-emerald-soft)] px-4 py-2.5 text-xs font-medium text-[var(--safe-emerald)]">
            {toast}
          </div>
        )}

        {data.vendorHistory && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-[var(--warn-amber)]/30 bg-[var(--warn-amber-soft)] px-4 py-3 text-xs text-[var(--warn-amber)]">
            <History className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">
                Cross-session memory match: {data.vendorHistory.count} tasks linked to this vendor in your history
              </p>
              <p className="mt-0.5 text-[var(--ink-secondary)]">
                Also tracked: {data.vendorHistory.relatedTitles.join(" · ")}
                {data.vendorHistory.totalRedFlagsInSession > 0
                  ? ` (${data.vendorHistory.totalRedFlagsInSession} red flag${data.vendorHistory.totalRedFlagsInSession > 1 ? "s" : ""} recorded across your documents)`
                  : ""}
              </p>
            </div>
          </div>
        )}

        {/* Title Header */}
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-white p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-[var(--ink-primary)] sm:text-2xl">
                {data.task.title}
              </h1>
              <p className="mt-1 flex flex-wrap gap-3 text-xs text-[var(--ink-muted)]">
                {data.task.vendorName && <span>{data.task.vendorName}</span>}
                {data.task.referenceId && <span className="font-mono">{data.task.referenceId}</span>}
                {data.task.amountInr ? (
                  <span className="font-semibold text-[var(--ink-primary)]">{formatInr(data.task.amountInr)}</span>
                ) : null}
                <span>Due {formatShortDate(data.task.dueDate)}</span>
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void sendFeedback("simpler_requested")}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--accent-saffron-soft)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--accent-saffron)] transition hover:brightness-95"
              >
                <Sparkles className="h-3 w-3" />
                Explain Simpler
              </button>
              <button
                type="button"
                onClick={() => void sendFeedback("thumbs_up")}
                aria-label="Helpful"
                className="rounded-lg border border-[var(--border-subtle)] p-1.5 text-[var(--ink-secondary)] hover:text-[var(--safe-emerald)]"
              >
                <ThumbsUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void sendFeedback("thumbs_down")}
                aria-label="Needs improvement"
                className="rounded-lg border border-[var(--border-subtle)] p-1.5 text-[var(--ink-secondary)] hover:text-[var(--block-crimson)]"
              >
                <ThumbsDown className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="mt-4">
            <AdaptationPill
              policy={data.uiPolicy}
              weights={data.weights}
              latestReason={data.recentFeedback[0]?.reason ?? null}
            />
          </div>
        </section>

        <div className="grid gap-5 lg:grid-cols-3">
          {/* Left Main Column */}
          <div className="space-y-5 lg:col-span-2">
            {/* Document Decoder */}
            {doc && (
              <section className="rounded-2xl border border-[var(--border-subtle)] bg-white p-5">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
                    Decoded Document ({doc.fileNameSanitized})
                  </h2>
                  <span className="rounded-full bg-[var(--bg-muted)] px-2 py-0.5 text-[10px] font-mono text-[var(--ink-secondary)]">
                    OCR {Math.round(doc.ocrConfidence * 100)}%
                  </span>
                </div>
                <p className="mt-2 rounded-xl bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--ink-primary)]">
                  {doc.plainSummary}
                </p>

                {redFlags.length > 0 && (
                  <div className="mt-3 space-y-1.5">
                    {redFlags.map((flag) => (
                      <div
                        key={flag}
                        className="flex items-start gap-2 rounded-lg bg-[var(--block-crimson-soft)] px-3 py-2 text-xs text-[var(--block-crimson)]"
                      >
                        <FileWarning className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        {flag}
                      </div>
                    ))}
                  </div>
                )}

                <dl className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
                  {Object.entries(extractedFields).map(([k, v]) => (
                    <div key={k} className="rounded-lg border border-[var(--border-subtle)] p-2.5">
                      <dt className="text-[10px] text-[var(--ink-muted)]">{k}</dt>
                      <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">{v}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}

            {/* Token Factory Independent 2nd-Opinion Bill Auditor */}
            <section className="rounded-2xl border border-[var(--border-subtle)] bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
                    2nd-Opinion Audit (Token Factory)
                  </h2>
                  <p className="text-[11px] text-[var(--ink-muted)]">
                    Cross-check Sarvam 105B with an independent open-weight model (Gemma 4 / GLM 5.3 Flash)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void runSecondOpinion()}
                  disabled={auditLoading}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--indigo-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--indigo-ink)] transition hover:brightness-95 disabled:opacity-60"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {auditLoading ? "Auditing…" : secondOpinion ? "Re-run Audit" : "Double-Check Bill"}
                </button>
              </div>

              {secondOpinion && (
                <div className="mt-3 space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--ink-primary)]">{secondOpinion.modelUsed}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        secondOpinion.verdict === "additional_risk"
                          ? "bg-[var(--warn-amber-soft)] text-[var(--warn-amber)]"
                          : "bg-[var(--safe-emerald-soft)] text-[var(--safe-emerald)]"
                      }`}
                    >
                      {secondOpinion.verdict.replace("_", " ")} · {Math.round(secondOpinion.confidenceScore * 100)}%
                    </span>
                  </div>
                  <p className="text-[var(--ink-secondary)]">{secondOpinion.summary}</p>
                  {secondOpinion.additionalFlags.length > 0 && (
                    <ul className="list-disc space-y-1 pl-4 text-[var(--ink-primary)]">
                      {secondOpinion.additionalFlags.map((flag) => (
                        <li key={flag}>{flag}</li>
                      ))}
                    </ul>
                  )}
                  <p className="font-medium text-[var(--indigo-ink)]">
                    Recommended: {secondOpinion.recommendedAction}
                  </p>
                </div>
              )}
            </section>

            {/* Action Steps */}
            <section className="rounded-2xl border border-[var(--border-subtle)] bg-white p-5">
              <h2 className="mb-3 text-sm font-semibold text-[var(--ink-primary)]">
                Action Plan ({data.uiPolicy.stepGranularity} granularity)
              </h2>
              <div className="space-y-2">
                {data.steps.map((step) => (
                  <button
                    key={step.id}
                    type="button"
                    onClick={() => void toggleStep(step.id, step.isCompleted)}
                    className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition ${
                      step.isCompleted === 1
                        ? "border-[var(--safe-emerald)]/30 bg-[var(--safe-emerald-soft)]/50"
                        : "border-[var(--border-subtle)] bg-white hover:border-[var(--ink-muted)]"
                    }`}
                  >
                    {step.isCompleted === 1 ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--safe-emerald)]" />
                    ) : (
                      <Circle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ink-muted)]" />
                    )}
                    <div>
                      <p
                        className={`text-sm font-medium ${
                          step.isCompleted === 1
                            ? "text-[var(--ink-muted)] line-through"
                            : "text-[var(--ink-primary)]"
                        }`}
                      >
                        {step.stepOrder}. {step.title}
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">{step.descriptionPlain}</p>
                    </div>
                  </button>
                ))}
              </div>
            </section>

            {/* Formal Draft Editor */}
            {activeDraft && (
              <section className="rounded-2xl border border-[var(--border-subtle)] bg-white p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
                      Ready-to-Send {activeDraft.channel === "whatsapp" ? "WhatsApp Message" : "Formal Draft"}
                    </h2>
                    <p className="text-[11px] text-[var(--ink-muted)]">
                      Tone: {activeDraft.tone} · Edit & save to teach KalNahi your style
                    </p>
                  </div>
                  <select
                    value={draftLang}
                    onChange={(e) => void handleRegenerateDraft(e.target.value as SupportedLanguage)}
                    className="rounded-lg border border-[var(--border-subtle)] bg-white px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)]"
                  >
                    {LANGUAGE_OPTIONS.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.label} ({l.englishName.split(" ")[0]})
                      </option>
                    ))}
                  </select>
                </div>

                {activeDraft.subject && (
                  <p className="mb-2 rounded-lg bg-[var(--bg-muted)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)]">
                    Subject: {activeDraft.subject}
                  </p>
                )}

                <textarea
                  value={draftBody}
                  onChange={(e) => setDraftBody(e.target.value)}
                  rows={6}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-sm leading-relaxed text-[var(--ink-primary)] focus:border-[var(--accent-saffron)] focus:outline-none"
                />

                <div className="mt-3 flex flex-wrap gap-2">
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(draftBody)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => showToast("Opened in WhatsApp — complete send, then check off the step!")}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0b7a53] px-3.5 py-2 text-xs font-semibold text-white hover:brightness-95"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    Send on WhatsApp
                  </a>
                  <a
                    href={`mailto:?subject=${encodeURIComponent(activeDraft.subject ?? data.task.title)}&body=${encodeURIComponent(draftBody)}`}
                    onClick={() => showToast("Opened in your email app — hit send to dispatch!")}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--ink-primary)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#232934]"
                  >
                    <Mail className="h-3.5 w-3.5" />
                    Open in Email
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleSaveDraft()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-white px-3 py-2 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-muted)]"
                  >
                    <Save className="h-3.5 w-3.5" />
                    Save &amp; Learn Style
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(draftBody);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1800);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-white px-3 py-2 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-muted)]"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {copied ? "Copied!" : "Copy"}
                  </button>
                </div>
              </section>
            )}
          </div>

          {/* Right Column: Memory Card + Linked Tasks */}
          <div className="space-y-5">
            {data.memoryCard && (
              <section className="rounded-2xl border border-[var(--border-subtle)] bg-white p-5">
                <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
                  Resume Where You Left Off
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-[var(--ink-secondary)]">
                  {data.memoryCard.lastSummary}
                </p>
                <p className="mt-3 rounded-xl bg-[var(--accent-saffron-soft)] px-3 py-2 text-xs font-medium text-[var(--accent-saffron)]">
                  Next: {data.memoryCard.nextAction}
                </p>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() => void handleSpeak(false)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-white px-3 py-2 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-muted)]"
                  >
                    <Volume2 className="h-3.5 w-3.5 text-[var(--accent-saffron)]" />
                    Play Recap
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSpeak(true)}
                    className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-2 text-[11px] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                    title="Replay audio (teaches KalNahi you prefer spoken guidance)"
                  >
                    Repeat
                  </button>
                </div>
              </section>
            )}

            {data.links.length > 0 && (
              <section className="rounded-2xl border border-[var(--border-subtle)] bg-white p-5">
                <h2 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--ink-primary)]">
                  <GitBranch className="h-4 w-4 text-[var(--accent-saffron)]" />
                  Intersecting Tasks
                </h2>
                <div className="mt-3 space-y-2">
                  {data.links.map((link) =>
                    link.relatedTask ? (
                      <Link
                        key={link.id}
                        href={`/tasks/${link.relatedTask.id}`}
                        className="block rounded-xl border border-[var(--border-subtle)] p-3 text-xs transition hover:border-[var(--accent-saffron)]"
                      >
                        <span className="text-[10px] font-medium uppercase tracking-wide text-[var(--accent-saffron)]">
                          {link.relationType.replace("_", " ")}
                        </span>
                        <p className="mt-0.5 font-medium text-[var(--ink-primary)]">
                          {link.relatedTask.title}
                        </p>
                      </Link>
                    ) : null
                  )}
                </div>
              </section>
            )}

            <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-muted)]/60 p-4 text-xs text-[var(--ink-secondary)]">
              <div className="flex items-center gap-1.5 font-semibold text-[var(--ink-primary)]">
                <AlertTriangle className="h-3.5 w-3.5 text-[var(--warn-amber)]" />
                Active Safety Thresholds
              </div>
              <p className="mt-1.5 leading-relaxed">
                During calls on this task, KalNahi pauses to confirm money terms at{" "}
                <strong>{Math.round(data.uiPolicy.confirmThreshold * 100)}%</strong> and hard-blocks OTP/card/ID requests at{" "}
                <strong>{Math.round(data.uiPolicy.hardBlockThreshold * 100)}%</strong>.
              </p>
            </section>
          </div>
        </div>
      </main>
      <AdaptationDiffToast diff={adaptDiff} onDismiss={() => setAdaptDiff(null)} />
    </div>
  );
}
