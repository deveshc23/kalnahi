"use client";

import Link from "next/link";
import { Activity, ShieldCheck, Trash2, Sparkles } from "lucide-react";
import { useState } from "react";

interface AppHeaderProps {
  mockMode: boolean;
  onSessionPurged?: () => void;
}

export function AppHeader({ mockMode, onSessionPurged }: AppHeaderProps) {
  const [purging, setPurging] = useState(false);

  async function handlePurge() {
    if (!confirm("Erase all tasks, transcripts, and learned adaptation data for this browser session?")) return;
    setPurging(true);
    try {
      await fetch("/api/session", { method: "DELETE" });
      if (onSessionPurged) onSessionPurged();
      else window.location.href = "/";
    } finally {
      setPurging(false);
    }
  }

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5 group">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--ink-primary)] text-white shadow-sm transition-transform group-hover:scale-105">
            <ShieldCheck className="h-5 w-5 text-[#f59e0b]" />
          </div>
          <div className="leading-tight">
            <div className="flex items-baseline gap-1.5">
              <span className="text-base font-semibold tracking-tight text-[var(--ink-primary)]">
                KalNahi
              </span>
              <span className="text-xs font-medium text-[var(--accent-saffron)]">कल नहीं</span>
            </div>
            <p className="hidden text-[11px] text-[var(--ink-muted)] sm:block">
              Adaptive Execution Agent · Powered by Sarvam AI
            </p>
          </div>
        </Link>

        <nav className="flex items-center gap-2 sm:gap-3">
          <Link
            href="/insights"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-white px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] transition hover:border-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
          >
            <Activity className="h-3.5 w-3.5 text-[var(--accent-saffron)]" />
            <span className="hidden sm:inline">Adaptation & Audit</span>
            <span className="sm:hidden">Log</span>
          </Link>

          <span
            title={
              mockMode
                ? "Running deterministic local mock adapters (zero credits used)"
                : "Connected live to Sarvam AI APIs"
            }
            className={
              mockMode
                ? "inline-flex items-center gap-1.5 rounded-full border border-[var(--warn-amber)]/30 bg-[var(--warn-amber-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--warn-amber)]"
                : "inline-flex items-center gap-1.5 rounded-full border border-[var(--safe-emerald)]/30 bg-[var(--safe-emerald-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--safe-emerald)]"
            }
          >
            <Sparkles className="h-3 w-3" />
            {mockMode ? "Demo Simulation" : "Live Sarvam"}
          </span>

          <button
            type="button"
            onClick={handlePurge}
            disabled={purging}
            title="Clear session data (privacy purge)"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-[var(--ink-muted)] transition hover:border-[var(--border-subtle)] hover:bg-white hover:text-[var(--block-crimson)] disabled:opacity-50"
            aria-label="Clear session data"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </nav>
      </div>
    </header>
  );
}
