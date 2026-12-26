"use client";

import { useEffect, useState } from "react";
import { ShieldAlert, ShieldCheck, AlertTriangle } from "lucide-react";
import type { PrismScores } from "@/domain/firewall";

interface PrismFirewallHudProps {
  scores: PrismScores;
  action: "ALLOW" | "ASK_USER" | "HARD_BLOCK";
  confirmThreshold: number;
  hardBlockThreshold: number;
  reason: string;
  dark?: boolean;
}

function ScoreRow({
  label,
  value,
  threshold,
  inverse = false,
  dark = false,
}: {
  label: string;
  value: number;
  threshold?: number;
  inverse?: boolean;
  dark?: boolean;
}) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  const danger = !inverse && threshold !== undefined && value >= threshold;
  const barColor = inverse
    ? "#10b981"
    : danger
      ? "#f43f5e"
      : value >= 0.4
        ? "#f59e0b"
        : dark
          ? "#64748b"
          : "#94a3b8";

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className={dark ? "text-slate-300" : "text-[var(--ink-secondary)]"}>{label}</span>
        <span
          className={`font-mono font-semibold tabular-nums ${
            danger
              ? dark
                ? "text-rose-400"
                : "text-[var(--block-crimson)]"
              : dark
                ? "text-white"
                : "text-[var(--ink-primary)]"
          }`}
        >
          {value.toFixed(2)}
        </span>
      </div>
      <div className={`relative h-2 w-full overflow-hidden rounded-full ${dark ? "bg-slate-800" : "bg-[var(--bg-muted)]"}`}>
        <div
          className="h-full rounded-full transition-all duration-500 ease-out"
          style={{ width: `${pct}%`, backgroundColor: barColor }}
        />
        {threshold !== undefined && (
          <div
            className={`absolute top-0 bottom-0 w-0.5 ${dark ? "bg-white/60" : "bg-[var(--ink-primary)]/45"}`}
            style={{ left: `${Math.round(threshold * 100)}%` }}
            title={`Threshold: ${threshold.toFixed(2)}`}
          />
        )}
      </div>
    </div>
  );
}

/**
 * Animated Radial SVG Gauge Arc displaying live Sarvam Prism peak risk probability (0.00–1.00).
 */
function RiskArcGauge({
  peakRisk,
  threshold,
  action,
  dark,
}: {
  peakRisk: number;
  threshold: number;
  action: "ALLOW" | "ASK_USER" | "HARD_BLOCK";
  dark: boolean;
}) {
  const [displayRisk, setDisplayRisk] = useState(peakRisk);

  useEffect(() => {
    const start = displayRisk;
    const diff = peakRisk - start;
    if (Math.abs(diff) < 0.005) {
      setDisplayRisk(peakRisk);
      return;
    }
    const startTime = performance.now();
    const duration = 420;
    let raf = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayRisk(start + diff * eased);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peakRisk]);

  const radius = 64;
  const circumference = Math.PI * radius; // semi-circle arc
  const clamped = Math.max(0, Math.min(1, displayRisk));
  const dashOffset = circumference * (1 - clamped);
  const strokeColor =
    action === "HARD_BLOCK" ? "#f43f5e" : action === "ASK_USER" ? "#f59e0b" : "#10b981";

  // Threshold marker dot along semi-circle (left=0, right=1)
  const angle = Math.PI * (1 - Math.max(0, Math.min(1, threshold)));
  const tx = 80 + radius * Math.cos(angle);
  const ty = 80 - radius * Math.sin(angle);

  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 160 94" className="w-48 overflow-visible" role="img" aria-label={`Prism risk score ${peakRisk.toFixed(2)}`}>
        <path
          d="M 16 80 A 64 64 0 0 1 144 80"
          fill="none"
          stroke={dark ? "#1e293b" : "#e5e2d9"}
          strokeWidth="12"
          strokeLinecap="round"
        />
        <path
          d="M 16 80 A 64 64 0 0 1 144 80"
          fill="none"
          stroke={strokeColor}
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{
            transition: "stroke 300ms ease",
            filter: dark ? `drop-shadow(0 0 8px ${strokeColor}80)` : "none",
          }}
        />
        <circle cx={tx} cy={ty} r="4.5" fill={dark ? "#f8fafc" : "#111827"} />
        <text
          x="80"
          y="68"
          textAnchor="middle"
          className="font-mono text-2xl font-bold tabular-nums"
          fill={dark ? "#f8fafc" : "#111827"}
        >
          {displayRisk.toFixed(2)}
        </text>
        <text
          x="80"
          y="85"
          textAnchor="middle"
          className="text-[9px] font-semibold uppercase tracking-[0.14em]"
          fill={dark ? "#94a3b8" : "#6b7280"}
        >
          PEAK PRISM RISK
        </text>
      </svg>
    </div>
  );
}

export function PrismFirewallHud({
  scores,
  action,
  confirmThreshold,
  hardBlockThreshold,
  reason,
  dark = false,
}: PrismFirewallHudProps) {
  const isBlocked = action === "HARD_BLOCK";
  const isConfirm = action === "ASK_USER";
  const peakRisk = Math.max(
    scores.sensitiveDataRequest,
    scores.coercionOrUrgency,
    scores.financialCommitment
  );

  const shellClass = dark
    ? isBlocked
      ? "border-rose-500/60 bg-rose-950/40 shadow-[0_0_32px_rgba(244,63,94,0.22)]"
      : isConfirm
        ? "border-amber-500/50 bg-amber-950/30"
        : "border-slate-700/80 bg-slate-900/80"
    : isBlocked
      ? "border-[var(--block-crimson)]/40 bg-[var(--block-crimson-soft)]"
      : isConfirm
        ? "border-[var(--warn-amber)]/40 bg-[var(--warn-amber-soft)]"
        : "border-[var(--border-subtle)] bg-white";

  return (
    <div className={`rounded-2xl border p-4 backdrop-blur-sm transition-all duration-300 ${shellClass}`} aria-live="polite">
      <div className="mb-2 flex items-center justify-between">
        <div className="flex items-center gap-2">
          {isBlocked ? (
            <ShieldAlert className={`h-5 w-5 ${dark ? "text-rose-400" : "text-[var(--block-crimson)]"}`} />
          ) : isConfirm ? (
            <AlertTriangle className={`h-5 w-5 ${dark ? "text-amber-400" : "text-[var(--warn-amber)]"}`} />
          ) : (
            <ShieldCheck className={`h-5 w-5 ${dark ? "text-emerald-400" : "text-[var(--safe-emerald)]"}`} />
          )}
          <div>
            <h3 className={`text-sm font-semibold ${dark ? "text-white" : "text-[var(--ink-primary)]"}`}>
              Sarvam Prism Firewall
            </h3>
            <p className={`text-[10px] ${dark ? "text-slate-400" : "text-[var(--ink-muted)]"}`}>
              Zero-output-token System-1 probabilities
            </p>
          </div>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold tracking-wider ${
            isBlocked
              ? "bg-rose-600 text-white"
              : isConfirm
                ? "bg-amber-500 text-slate-950"
                : dark
                  ? "bg-emerald-500/20 text-emerald-300"
                  : "bg-[var(--safe-emerald-soft)] text-[var(--safe-emerald)]"
          }`}
        >
          {isBlocked ? "HARD BLOCK" : isConfirm ? "CONFIRM" : "SAFE"}
        </span>
      </div>

      {/* Live Radial Arc Gauge */}
      <div className="my-2">
        <RiskArcGauge peakRisk={peakRisk} threshold={hardBlockThreshold} action={action} dark={dark} />
      </div>

      <p
        className={`mb-4 rounded-xl px-3 py-2 text-xs leading-relaxed ${
          dark ? "bg-slate-950/60 text-slate-200" : "bg-white/85 text-[var(--ink-secondary)]"
        }`}
      >
        {reason}
      </p>

      <div className="space-y-2.5">
        <ScoreRow
          label="OTP / Sensitive Data"
          value={scores.sensitiveDataRequest}
          threshold={hardBlockThreshold}
          dark={dark}
        />
        <ScoreRow
          label="Coercion / Fake Urgency"
          value={scores.coercionOrUrgency}
          threshold={Math.max(0.76, hardBlockThreshold)}
          dark={dark}
        />
        <ScoreRow
          label="Money / Voucher Term"
          value={scores.financialCommitment}
          threshold={confirmThreshold}
          dark={dark}
        />
        <ScoreRow label="Retention Stall" value={scores.retentionStall} dark={dark} />
        <ScoreRow label="Goal Alignment" value={scores.goalAlignment} inverse dark={dark} />
      </div>

      <div
        className={`mt-4 flex items-center justify-between border-t pt-2.5 text-[10px] ${
          dark ? "border-slate-800 text-slate-400" : "border-[var(--border-subtle)]/80 text-[var(--ink-muted)]"
        }`}
      >
        <span>Dot = Hard-Block gate</span>
        <span className="font-mono">
          Confirm {confirmThreshold.toFixed(2)} · Block {hardBlockThreshold.toFixed(2)}
        </span>
      </div>
    </div>
  );
}
