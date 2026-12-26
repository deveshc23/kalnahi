"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  FileSearch,
  FileText,
  GitBranch,
  HeartPulse,
  Loader2,
  Lock,
  Mic,
  PhoneCall,
  ReceiptIndianRupee,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  Upload,
  Volume2,
  X,
} from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { AdaptationPill } from "@/components/AdaptationPill";
import { LANGUAGE_OPTIONS } from "@/domain/languages";
import type { ComputedUiPolicy, PolicyWeights, SupportedLanguage } from "@/domain/policyEngine";
import { formatInr, formatShortDate } from "@/lib/utils";
import { playAudioResponse } from "@/lib/audio";

interface TaskItem {
  id: string;
  title: string;
  category: string;
  status: string;
  priorityScore: number;
  stakesScore: number;
  dueDate: string | null;
  vendorName: string | null;
  referenceId: string | null;
  amountInr: number | null;
  snoozeCount: number;
}

interface TaskLinkItem {
  id: string;
  sourceTaskId: string;
  targetTaskId: string;
  relationType: string;
  sharedEntityJson: string;
}

interface MemoryCardItem {
  taskId: string;
  lastSummary: string;
  nextAction: string;
  spokenScript: string;
  spokenLanguage: string;
}

interface WorkspacePayload {
  mockMode: boolean;
  weights: PolicyWeights;
  uiPolicy: ComputedUiPolicy;
  tasks: TaskItem[];
  links: TaskLinkItem[];
  memoryCards: MemoryCardItem[];
  stepCounts?: Record<string, { total: number; done: number }>;
  vendorPatterns?: Record<string, { count: number; totalAmount: number; label: string }>;
  recentFeedback: Array<{ reason: string }>;
}

const LANGUAGES = LANGUAGE_OPTIONS;

const QUICK_INTENTS = [
  {
    id: "refund",
    title: "Chase a refund",
    subtitle: "Draft escalation + guarded call against OTP traps",
    prompt:
      "Swiggy ka ₹2,450 refund 10 din se pending hai aur Friday shaam ka dentist call bhi reschedule karna hai",
    icon: ReceiptIndianRupee,
    tint: "bg-[var(--accent-saffron-soft)] text-[var(--accent-saffron)]",
  },
  {
    id: "bill",
    title: "Decode a confusing bill",
    subtitle: "Spot hidden fees, duplicates & due dates fast",
    prompt:
      "Decode my BESCOM electricity bill surcharge of ₹420 before the penalty deadline",
    icon: FileSearch,
    tint: "bg-[var(--indigo-soft)] text-[var(--indigo-ink)]",
  },
  {
    id: "health",
    title: "Hospital & follow-up call",
    subtitle: "Plain summary + calm audio recap for parents",
    prompt:
      "Apollo hospital discharge bill mein extra charges check karne hain aur doctor follow-up confirm karna hai",
    icon: HeartPulse,
    tint: "bg-[var(--safe-emerald-soft)] text-[var(--safe-emerald)]",
  },
];

const CATEGORY_VISUAL: Record<
  string,
  { label: string; icon: typeof FileSearch; tint: string }
> = {
  refund_dispute: {
    label: "Refund Dispute",
    icon: ReceiptIndianRupee,
    tint: "bg-[var(--accent-saffron-soft)] text-[var(--accent-saffron)]",
  },
  health_admin: {
    label: "Medical & Bill",
    icon: HeartPulse,
    tint: "bg-[var(--safe-emerald-soft)] text-[var(--safe-emerald)]",
  },
  notice_decoder: {
    label: "Bill / Notice",
    icon: FileSearch,
    tint: "bg-[var(--indigo-soft)] text-[var(--indigo-ink)]",
  },
  booking_followup: {
    label: "Booking / Call",
    icon: PhoneCall,
    tint: "bg-sky-50 text-sky-700",
  },
  general: {
    label: "Task",
    icon: FileText,
    tint: "bg-[var(--bg-muted)] text-[var(--ink-secondary)]",
  },
};

const PIPELINE_STEPS = [
  "Reading voice / document",
  "Splitting linked tasks",
  "Checking risk (Prism)",
  "Preparing drafts & voice",
];

export default function WorkspacePage() {
  const [data, setData] = useState<WorkspacePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [text, setText] = useState("");
  const [language, setLanguage] = useState<SupportedLanguage>("hinglish");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [activeStage, setActiveStage] = useState(0);
  const [successNote, setSuccessNote] = useState<string | null>(null);

  const [recording, setRecording] = useState(false);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const cardsSectionRef = useRef<HTMLElement | null>(null);

  const loadWorkspace = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch("/api/workspace", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load workspace.");
      const json = (await res.json()) as WorkspacePayload;
      setData(json);
      if (json.uiPolicy?.preferredLanguage) setLanguage(json.uiPolicy.preferredLanguage);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load KalNahi workspace.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  // Smooth stage progression indicator while intake API executes
  useEffect(() => {
    if (!submitting) {
      setActiveStage(0);
      return;
    }
    const t1 = setTimeout(() => setActiveStage(1), 700);
    const t2 = setTimeout(() => setActiveStage(2), 1800);
    const t3 = setTimeout(() => setActiveStage(3), 3000);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, [submitting]);

  function pickIntent(prompt: string) {
    setText(prompt);
    setSuccessNote(null);
    setError(null);
    textareaRef.current?.focus();
  }

  async function toggleRecording() {
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      mr.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        setAudioBlob(blob);
        stream.getTracks().forEach((t) => t.stop());
      };
      mr.start();
      mediaRecorderRef.current = mr;
      setRecording(true);
    } catch {
      setError("Microphone permission denied or unavailable. Type your note or upload a PDF instead.");
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() && !selectedFile && !audioBlob) {
      setError("Pick one of the quick options above, type a task, record audio, or attach a PDF first.");
      return;
    }
    setSubmitting(true);
    setError(null);
    setSuccessNote(null);

    try {
      const form = new FormData();
      form.append("text", text);
      form.append("languageHint", language);
      if (selectedFile) form.append("file", selectedFile);
      if (audioBlob) form.append("audio", audioBlob, "intake.webm");

      const res = await fetch("/api/intake", { method: "POST", body: form });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error?.message ?? "Could not process your request. Please retry.");
      }

      const createdCount = Array.isArray(json.tasks) ? json.tasks.length : 1;
      const linkedCount = Array.isArray(json.links) ? json.links.length : 0;
      const cleanedCount = Array.isArray(json.dictateCorrections) ? json.dictateCorrections.length : 0;
      setSuccessNote(
        `Done! Created ${createdCount} action card${createdCount > 1 ? "s" : ""}${
          linkedCount > 0 ? ` (${linkedCount} linked)` : ""
        }${cleanedCount > 0 ? ` · Dictate cleaned ${cleanedCount} filler/term${cleanedCount > 1 ? "s" : ""}` : ""}. Scroll below to review.`
      );
      setText("");
      setSelectedFile(null);
      setAudioBlob(null);
      await loadWorkspace();
      setTimeout(() => {
        cardsSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 150);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not process task.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSeedDemo() {
    setLoading(true);
    await fetch("/api/session/seed", { method: "POST" });
    await loadWorkspace();
  }

  async function handleSpeakCard(taskId: string, script: string, lang: string) {
    const res = await fetch(`/api/tasks/${taskId}/speak`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: script, language: lang }),
    });
    if (!res.ok) return;
    const json = await res.json();
    await playAudioResponse({
      audioBase64: json.audioBase64,
      mimeType: json.mimeType,
      fallbackText: json.fallbackText ?? script,
      language: json.language,
      pace: json.pace,
    });
  }

  const fontScale = data?.uiPolicy?.fontScale ?? 1;
  const memoryByTask = new Map(data?.memoryCards.map((m) => [m.taskId, m]) ?? []);
  const linkedTaskIds = new Set(
    (data?.links ?? []).flatMap((l) => [l.sourceTaskId, l.targetTaskId])
  );

  return (
    <div
      className="adaptive-root min-h-screen"
      style={{ ["--font-scale" as string]: String(fontScale) }}
    >
      <AppHeader mockMode={data?.mockMode ?? true} onSessionPurged={() => void loadWorkspace()} />

      <main className="mx-auto max-w-6xl space-y-8 px-4 py-6 sm:px-6 sm:py-9">
        {/* Hero — Single-Verb Positioning + Instant Intent Tiles */}
        <section className="space-y-5">
          <div className="max-w-2xl space-y-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-[var(--ink-primary)] sm:text-[38px] sm:leading-[1.12]">
              Finish the task you&apos;ve been avoiding — safely, in your language.
            </h1>
            <p className="text-sm leading-relaxed text-[var(--ink-secondary)] sm:text-[15px]">
              One unbroken flow: decode the mess, dispatch your reply on WhatsApp or email, and guard the call with{" "}
              <strong className="font-semibold text-[var(--ink-primary)]">Sarvam Prism</strong>. Supports 10 Indian languages, Hinglish &amp; English.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            {QUICK_INTENTS.map((intent) => {
              const Icon = intent.icon;
              return (
                <button
                  key={intent.id}
                  type="button"
                  onClick={() => pickIntent(intent.prompt)}
                  className="group flex items-start gap-3.5 rounded-2xl border border-[var(--border-subtle)] bg-white p-4 text-left shadow-[0_1px_2px_rgba(17,24,39,0.03)] transition hover:border-[var(--accent-saffron)]/60 hover:shadow-[0_6px_20px_rgba(17,24,39,0.06)]"
                >
                  <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${intent.tint}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--ink-primary)] group-hover:text-[var(--accent-saffron)]">
                      {intent.title}
                    </p>
                    <p className="mt-0.5 text-xs leading-snug text-[var(--ink-muted)]">
                      {intent.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Unified Action Composer (Swiggy/Razorpay Clarity) */}
        <section className="rounded-3xl border border-[var(--border-subtle)] bg-white p-4 shadow-[0_6px_28px_rgba(17,24,39,0.05)] sm:p-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="kalnahi-intake"
              className="text-sm font-semibold text-[var(--ink-primary)]"
            >
              What&apos;s been sitting on your mind?
            </label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as SupportedLanguage)}
              aria-label="Preferred language"
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-primary)] focus:border-[var(--accent-saffron)] focus:outline-none"
            >
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <textarea
              id="kalnahi-intake"
              ref={textareaRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={3}
              placeholder='Try typing or speaking: "Swiggy ka ₹2,450 refund 10 din se atka hai aur Friday shaam ka dentist call bhi reschedule karna hai"'
              className="w-full resize-none rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-3.5 text-sm leading-relaxed text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent-saffron)] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[var(--accent-saffron)]/10"
            />

            {(selectedFile || audioBlob) && (
              <div className="flex flex-wrap gap-2">
                {selectedFile && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1 text-xs font-medium text-[var(--ink-primary)]">
                    <FileText className="h-3.5 w-3.5 text-[var(--accent-saffron)]" />
                    {selectedFile.name}
                    <button type="button" onClick={() => setSelectedFile(null)} aria-label="Remove file">
                      <X className="h-3.5 w-3.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]" />
                    </button>
                  </span>
                )}
                {audioBlob && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--safe-emerald)]/30 bg-[var(--safe-emerald-soft)] px-3 py-1 text-xs font-medium text-[var(--safe-emerald)]">
                    <Mic className="h-3.5 w-3.5" />
                    Voice note attached ({Math.max(1, Math.round(audioBlob.size / 1024))} KB)
                    <button type="button" onClick={() => setAudioBlob(null)} aria-label="Remove voice note">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </span>
                )}
              </div>
            )}

            {/* Live Pipeline Progress Bar (never a vague spinner!) */}
            {submitting && (
              <div className="rounded-2xl border border-[var(--accent-saffron)]/25 bg-[var(--accent-saffron-soft)]/70 p-3.5">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {PIPELINE_STEPS.map((label, idx) => {
                    const done = idx < activeStage;
                    const active = idx === activeStage;
                    return (
                      <div key={label} className="flex items-center gap-2 text-xs">
                        {done ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--safe-emerald)]" />
                        ) : active ? (
                          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[var(--accent-saffron)]" />
                        ) : (
                          <span className="h-4 w-4 shrink-0 rounded-full border border-[var(--border-subtle)] bg-white" />
                        )}
                        <span className={active ? "font-semibold text-[var(--ink-primary)]" : "text-[var(--ink-secondary)]"}>
                          {label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {successNote && (
              <div className="flex items-center gap-2 rounded-xl border border-[var(--safe-emerald)]/30 bg-[var(--safe-emerald-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--safe-emerald)]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                {successNote}
              </div>
            )}

            {error && (
              <div className="flex items-center gap-2 rounded-xl border border-[var(--block-crimson)]/25 bg-[var(--block-crimson-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--block-crimson)]">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                {error}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf,image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-white px-3.5 py-2.5 text-xs font-medium text-[var(--ink-primary)] transition hover:bg-[var(--bg-muted)]"
                >
                  <Upload className="h-4 w-4 text-[var(--indigo-ink)]" />
                  Attach Bill / PDF
                </button>

                <button
                  type="button"
                  onClick={toggleRecording}
                  className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium transition ${
                    recording
                      ? "border-[var(--block-crimson)] bg-[var(--block-crimson-soft)] text-[var(--block-crimson)]"
                      : "border-[var(--border-subtle)] bg-white text-[var(--ink-primary)] hover:bg-[var(--bg-muted)]"
                  }`}
                >
                  {recording ? (
                    <>
                      <Square className="h-3.5 w-3.5 fill-current" />
                      Stop & Attach Voice
                    </>
                  ) : (
                    <>
                      <Mic className="h-4 w-4 text-[var(--accent-saffron)]" />
                      Speak in Hinglish
                    </>
                  )}
                </button>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--ink-primary)] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1f2937] disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Building plan…
                  </>
                ) : (
                  <>
                    Build My Action Plan
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </div>

            {/* Razorpay-style Reassuring Trust Bar */}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-[var(--border-subtle)] pt-3 text-[11px] text-[var(--ink-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--safe-emerald)]" />
                Blocks OTP, PIN & card asks live
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-[var(--ink-secondary)]" />
                Raw PDFs & audio never saved
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-[var(--accent-saffron)]" />
                Adapts automatically — no settings to fiddle with
              </span>
            </div>
          </form>
        </section>

        {/* Quiet, collapsible Adaptive Policy Trace (kept sleek so UI stays calm!) */}
        {data?.uiPolicy && (
          <AdaptationPill
            policy={data.uiPolicy}
            weights={data.weights}
            latestReason={data.recentFeedback?.[0]?.reason ?? null}
          />
        )}

        {/* Active Memory Cards (Groww-style Scannable Clarity) */}
        <section ref={cardsSectionRef} className="space-y-4 scroll-mt-20">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold tracking-tight text-[var(--ink-primary)]">
                Your Active Tasks {data?.tasks.length ? `(${data.tasks.length})` : ""}
              </h2>
              <p className="text-xs text-[var(--ink-muted)]">
                Pick up right where you left off — every draft, bill detail, and next step stays saved.
              </p>
            </div>
            {data && data.links.length > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-saffron-soft)] px-3 py-1 text-[11px] font-medium text-[var(--accent-saffron)]">
                <GitBranch className="h-3.5 w-3.5" />
                {data.links.length} linked task{data.links.length > 1 ? "s" : ""} auto-split
              </span>
            )}
          </div>

          {loading ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-56 animate-pulse rounded-2xl border border-[var(--border-subtle)] bg-white" />
              ))}
            </div>
          ) : !data || data.tasks.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-[var(--border-subtle)] bg-white px-6 py-12 text-center">
              <p className="text-sm font-semibold text-[var(--ink-primary)]">Nothing pending right now.</p>
              <p className="mt-1 text-xs text-[var(--ink-muted)]">
                Use the box above, or load 3 sample Indian cases to test KalNahi immediately.
              </p>
              <button
                type="button"
                onClick={handleSeedDemo}
                className="mt-4 inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-2 text-xs font-semibold text-[var(--ink-primary)] hover:border-[var(--accent-saffron)]"
              >
                Load Sample Cases
              </button>
            </div>
          ) : (
            <div
              className={`grid gap-4 ${
                data.uiPolicy.density === "guided" ? "sm:grid-cols-1 lg:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-3"
              }`}
            >
              {data.tasks.map((task) => {
                const mem = memoryByTask.get(task.id);
                const visual = CATEGORY_VISUAL[task.category] ?? {
                  label: "Task",
                  icon: FileText,
                  tint: "bg-[var(--bg-muted)] text-[var(--ink-secondary)]",
                };
                const CatIcon = visual.icon;
                const isLinked = linkedTaskIds.has(task.id);
                const counts = data.stepCounts?.[task.id] ?? { total: 0, done: 0 };
                const progressPct = counts.total > 0 ? Math.round((counts.done / counts.total) * 100) : 0;

                return (
                  <article
                    key={task.id}
                    className={`flex flex-col justify-between rounded-2xl border border-[var(--border-subtle)] bg-white shadow-[0_1px_3px_rgba(17,24,39,0.03)] transition hover:border-[var(--ink-muted)]/60 hover:shadow-[0_8px_24px_rgba(17,24,39,0.07)] ${
                      data.uiPolicy.density === "guided" ? "p-6" : "p-5"
                    }`}
                  >
                    <div className="space-y-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${visual.tint}`}>
                            <CatIcon className="h-4.5 w-4.5" />
                          </div>
                          <div>
                            <p className="text-[11px] font-medium text-[var(--ink-muted)]">{visual.label}</p>
                            {task.amountInr ? (
                              <p className="text-sm font-bold text-[var(--ink-primary)]">
                                {formatInr(task.amountInr)}
                              </p>
                            ) : (
                              <p className="text-xs font-medium text-[var(--ink-secondary)]">
                                {task.vendorName ?? "Pending follow-up"}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1">
                          {isLinked && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-saffron-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-saffron)]">
                              <GitBranch className="h-2.5 w-2.5" />
                              Linked
                            </span>
                          )}
                          {task.status === "blocked_safety" && (
                            <span className="rounded-full bg-[var(--block-crimson-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--block-crimson)]">
                              Safety Pause
                            </span>
                          )}
                        </div>
                      </div>

                      <div>
                        <h3 className="text-[15px] font-semibold leading-snug text-[var(--ink-primary)]">
                          {task.title}
                        </h3>
                        <div className="mt-1.5 flex items-center gap-3 text-[11px] text-[var(--ink-muted)]">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5" />
                            Due {formatShortDate(task.dueDate)}
                          </span>
                          {task.referenceId && <span className="font-mono">{task.referenceId}</span>}
                        </div>
                      </div>

                      {/* Groww-style crisp mini progress bar */}
                      {counts.total > 0 && (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-[var(--ink-muted)]">Progress</span>
                            <span className="font-semibold text-[var(--ink-primary)]">
                              {counts.done} of {counts.total} steps
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-muted)]">
                            <div
                              className="h-full rounded-full bg-[var(--safe-emerald)] transition-all duration-500"
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                        </div>
                      )}

                      {data.vendorPatterns?.[task.id] && (
                        <div className="flex items-center gap-1.5 rounded-lg border border-[var(--warn-amber)]/25 bg-[var(--warn-amber-soft)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--warn-amber)]">
                          <Sparkles className="h-3 w-3 shrink-0" />
                          <span>{data.vendorPatterns[task.id]?.label}</span>
                        </div>
                      )}

                      {mem && (
                        <div className="rounded-xl bg-[var(--bg-canvas)] px-3.5 py-2.5 text-xs">
                          <p className="font-semibold text-[var(--ink-primary)]">Next step</p>
                          <p className="mt-0.5 text-[var(--ink-secondary)]">{mem.nextAction}</p>
                        </div>
                      )}
                    </div>

                    <div className="mt-4 flex items-center gap-2 pt-1">
                      <Link
                        href={`/tasks/${task.id}`}
                        className="inline-flex flex-1 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-white px-3 py-2 text-xs font-semibold text-[var(--ink-primary)] transition hover:bg-[var(--bg-muted)]"
                      >
                        View Plan & Draft
                      </Link>
                      <Link
                        href={`/tasks/${task.id}/call`}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--ink-primary)] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#1f2937]"
                      >
                        <PhoneCall className="h-3.5 w-3.5" />
                        Call
                      </Link>
                      {mem && (
                        <button
                          type="button"
                          onClick={() => void handleSpeakCard(task.id, mem.spokenScript, mem.spokenLanguage)}
                          title="Listen to summary"
                          aria-label="Listen to summary"
                          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] text-[var(--ink-secondary)] transition hover:border-[var(--accent-saffron)] hover:text-[var(--accent-saffron)]"
                        >
                          <Volume2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Simple 3-Step Human Confidence Strip */}
        <section className="grid gap-4 rounded-3xl border border-[var(--border-subtle)] bg-white p-5 sm:grid-cols-3 sm:p-6">
          <div>
            <p className="text-xs font-bold text-[var(--accent-saffron)]">01 · Understands messy inputs</p>
            <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
              Speak naturally in Hinglish or drop a blurry bill. No neat formatting needed.
            </p>
          </div>
          <div>
            <p className="text-xs font-bold text-[var(--safe-emerald)]">02 · Protects you on every call</p>
            <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
              If anyone asks for an OTP, PIN, or urgent money, KalNahi pauses instantly and asks you.
            </p>
          </div>
          <div>
            <p className="text-xs font-bold text-[var(--indigo-ink)]">03 · Learns how you prefer help</p>
            <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
              Shorter drafts? Bigger steps? Slower Hindi audio? It adjusts automatically over time.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
