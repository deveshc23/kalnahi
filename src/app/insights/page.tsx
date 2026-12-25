"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Brain, ShieldAlert } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import type { ComputedUiPolicy } from "@/domain/policyEngine";

interface InsightsPayload {
  uiPolicy: ComputedUiPolicy;
  profiles: Array<{
    id: string;
    taskCategory: string;
    simplicityPref: number;
    voicePref: number;
    safetyStrictness: number;
    assertivenessPref: number;
    preferredLanguage: string;
    sampleCount: number;
  }>;
  feedbackEvents: Array<{
    id: string;
    signalType: string;
    reason: string;
    createdAt: string;
  }>;
  firewallEvents: Array<{
    id: string;
    riskCategory: string;
    probability: number;
    thresholdUsed: number;
    actionTaken: string;
    userDecision: string | null;
    createdAt: string;
  }>;
}

export default function InsightsPage() {
  const [data, setData] = useState<InsightsPayload | null>(null);
  const [mockMode, setMockMode] = useState(true);

  useEffect(() => {
    void (async () => {
      const [insRes, healthRes] = await Promise.all([
        fetch("/api/insights", { cache: "no-store" }),
        fetch("/api/health", { cache: "no-store" }),
      ]);
      if (insRes.ok) setData((await insRes.json()) as InsightsPayload);
      if (healthRes.ok) {
        const h = await healthRes.json();
        setMockMode(Boolean(h.mockMode));
      }
    })();
  }, []);

  return (
    <div className="min-h-screen">
      <AppHeader mockMode={mockMode} />

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Workspace
        </Link>

        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--ink-primary)]">
            Adaptation Policy & Firewall Audit
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Every adaptation weight update and every <strong className="text-[var(--ink-primary)]">Sarvam Prism</strong> safety intervention is logged transparently here.
          </p>
        </div>

        {/* Learned Policy Profiles */}
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-white p-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--ink-primary)]">
            <Brain className="h-4 w-4 text-[var(--accent-saffron)]" />
            Learned Contextual Policy Profiles
          </h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border-subtle)] text-[var(--ink-muted)]">
                <tr>
                  <th className="py-2 pr-4">Category</th>
                  <th className="py-2 pr-4">Language</th>
                  <th className="py-2 pr-4">Clarity</th>
                  <th className="py-2 pr-4">Voice</th>
                  <th className="py-2 pr-4">Safety</th>
                  <th className="py-2 pr-4">Firmness</th>
                  <th className="py-2">Signals</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {data?.profiles.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2.5 pr-4 font-medium capitalize text-[var(--ink-primary)]">
                      {p.taskCategory.replace("_", " ")}
                    </td>
                    <td className="py-2.5 pr-4 uppercase text-[var(--ink-secondary)]">{p.preferredLanguage}</td>
                    <td className="py-2.5 pr-4 font-mono">{Math.round(p.simplicityPref * 100)}%</td>
                    <td className="py-2.5 pr-4 font-mono">{Math.round(p.voicePref * 100)}%</td>
                    <td className="py-2.5 pr-4 font-mono text-[var(--block-crimson)]">{Math.round(p.safetyStrictness * 100)}%</td>
                    <td className="py-2.5 pr-4 font-mono">{Math.round(p.assertivenessPref * 100)}%</td>
                    <td className="py-2.5 font-mono">{p.sampleCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <div className="grid gap-5 lg:grid-cols-2">
          {/* Firewall Audit Log */}
          <section className="rounded-2xl border border-[var(--border-subtle)] bg-white p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-[var(--ink-primary)]">
              <ShieldAlert className="h-4 w-4 text-[var(--block-crimson)]" />
              Prism Firewall Interventions
            </h2>
            <div className="mt-3 space-y-2.5">
              {!data?.firewallEvents.length ? (
                <p className="text-xs text-[var(--ink-muted)]">
                  No safety interventions yet. Launch a live call on any task to test the OTP trap!
                </p>
              ) : (
                data.firewallEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--ink-primary)]">
                        {ev.riskCategory.replaceAll("_", " ")}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          ev.actionTaken === "HARD_BLOCK"
                            ? "bg-[var(--block-crimson)] text-white"
                            : "bg-[var(--warn-amber-soft)] text-[var(--warn-amber)]"
                        }`}
                      >
                        {ev.actionTaken}
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-[var(--ink-secondary)]">
                      Score {Math.round(ev.probability * 100)}% vs threshold {Math.round(ev.thresholdUsed * 100)}%
                      {ev.userDecision ? ` · Decision: ${ev.userDecision}` : ""}
                    </p>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Adaptation Signal History */}
          <section className="rounded-2xl border border-[var(--border-subtle)] bg-white p-5">
            <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
              Feedback & Learning Trace
            </h2>
            <div className="mt-3 space-y-2.5">
              {!data?.feedbackEvents.length ? (
                <p className="text-xs text-[var(--ink-muted)]">No adaptation events yet.</p>
              ) : (
                data.feedbackEvents.map((fb) => (
                  <div
                    key={fb.id}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs"
                  >
                    <span className="rounded bg-[var(--accent-saffron-soft)] px-1.5 py-0.5 text-[10px] font-medium uppercase text-[var(--accent-saffron)]">
                      {fb.signalType.replaceAll("_", " ")}
                    </span>
                    <p className="mt-1.5 text-[var(--ink-secondary)]">{fb.reason}</p>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
