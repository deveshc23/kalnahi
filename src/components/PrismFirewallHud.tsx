"use client";

import { ShieldAlert, ShieldCheck, AlertTriangle } from "lucide-react";
import type { PrismScores } from "@/domain/firewall";

interface PrismFirewallHudProps {
  scores: PrismScores;
  action: "ALLOW" | "ASK_USER" | "HARD_BLOCK";
  confirmThreshold: number;
  hardBlockThreshold: number;
  reason: string;
}

function ScoreRow({
  label,
  value,
  threshold,
  inverse = false,
}: {
  label: string;
  value: number;
  threshold?: number;
  inverse?: boolean;
}) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  const danger = !inverse && threshold !== undefined && value >= threshold;
  const barColor = inverse
    ? "#0b7a53"
    : danger
      ? "#be123c"
      : value >= 0.4
        ? "#b45309"
        : "#64748b";

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="text-[var(--ink-secondary)]">{label}</span>
        <span className={`font-mono font-semibold ${danger ? "text-[var(--block-crimson)]" : "text-[var(--ink-primary)]"}`}>
          {pct}%
        </span>
      </div>
      <div className="relative h-2 w-full overflow-hidden rounded-full bg-[var(--bg-muted)]">
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{ width: `${pct}%`, backgroundColor: barColor }}
        />
        {threshold !== undefined && (
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-[var(--ink-primary)]/40"
            style={{ left: `${Math.round(threshold * 100)}%` }}
            title={`Threshold: ${Math.round(threshold * 100)}%`}
          />
        )}
      </div>
    </div>
  );
}

export function PrismFirewallHud({
  scores,
  action,
  confirmThreshold,
  hardBlockThreshold,
  reason,
}: PrismFirewallHudProps) {
  const isBlocked = action === "HARD_BLOCK";
  const isConfirm = action === "ASK_USER";

  return (
    <div
      className={`rounded-2xl border p-4 transition-colors ${
        isBlocked
          ? "border-[var(--block-crimson)]/40 bg-[var(--block-crimson-soft)]"
          : isConfirm
            ? "border-[var(--warn-amber)]/40 bg-[var(--warn-amber-soft)]"
            : "border-[var(--border-subtle)] bg-white"
      }`}
      aria-live="polite"
    >
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          {isBlocked ? (
            <ShieldAlert className="h-5 w-5 text-[var(--block-crimson)]" />
          ) : isConfirm ? (
            <AlertTriangle className="h-5 w-5 text-[var(--warn-amber)]" />
          ) : (
            <ShieldCheck className="h-5 w-5 text-[var(--safe-emerald)]" />
          )}
          <div>
            <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
              Sarvam Prism Firewall
            </h3>
            <p className="text-[11px] text-[var(--ink-muted)]">
              Calibrated System-1 turn probabilities
            </p>
          </div>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${
            isBlocked
              ? "bg-[var(--block-crimson)] text-white"
              : isConfirm
                ? "bg-[var(--warn-amber)] text-white"
                : "bg-[var(--safe-emerald-soft)] text-[var(--safe-emerald)]"
          }`}
        >
          {isBlocked ? "HARD BLOCK" : isConfirm ? "CONFIRM" : "SAFE"}
        </span>
      </div>

      <p className="mb-4 rounded-lg bg-white/80 px-3 py-2 text-xs text-[var(--ink-secondary)]">
        {reason}
      </p>

      <div className="space-y-3">
        <ScoreRow
          label="OTP / Sensitive Data Request"
          value={scores.sensitiveDataRequest}
          threshold={hardBlockThreshold}
        />
        <ScoreRow
          label="Coercion / Fake Urgency"
          value={scores.coercionOrUrgency}
          threshold={Math.max(0.76, hardBlockThreshold)}
        />
        <ScoreRow
          label="Money / Voucher Commitment"
          value={scores.financialCommitment}
          threshold={confirmThreshold}
        />
        <ScoreRow label="Retention Stall / Delay" value={scores.retentionStall} />
        <ScoreRow label="Goal Alignment" value={scores.goalAlignment} inverse />
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-[var(--border-subtle)]/80 pt-2.5 text-[10px] text-[var(--ink-muted)]">
        <span>Marker = adaptive threshold</span>
        <span className="font-mono">
          Confirm {Math.round(confirmThreshold * 100)}% · Block {Math.round(hardBlockThreshold * 100)}%
        </span>
      </div>
    </div>
  );
}
