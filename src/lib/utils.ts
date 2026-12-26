import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function newId(prefix: string): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(8));
  return `${prefix}_${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function clamp01(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.max(0, Math.min(1, Number(value.toFixed(4))));
}

export function formatInr(amount: number | null | undefined): string {
  if (amount == null || Number.isNaN(amount)) return "—";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

/** A deadline in the words people use, counted in calendar days. `soon` means today, tomorrow or already late. */
export function formatDue(
  iso: string | null | undefined,
  now: Date = new Date()
): { label: string; soon: boolean } | null {
  if (!iso) return null;
  const due = new Date(iso);
  if (Number.isNaN(due.getTime())) return { label: `Due ${iso}`, soon: false };

  const midnight = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const days = Math.round((midnight(due) - midnight(now)) / 86_400_000);
  if (days < 0) return { label: days === -1 ? "1 day late" : `${-days} days late`, soon: true };
  if (days === 0) return { label: "Due today", soon: true };
  if (days === 1) return { label: "Due tomorrow", soon: true };

  const month = due.toLocaleDateString("en-IN", { month: "short" });
  const date = `${due.getDate()} ${month}${due.getFullYear() === now.getFullYear() ? "" : ` ${due.getFullYear()}`}`;
  // Within the week the weekday says it best; beyond that it becomes ambiguous.
  return { label: days > 6 ? `Due ${date}` : `Due ${due.toLocaleDateString("en-IN", { weekday: "long" })}`, soon: false };
}

/** When something happened: "Today, 10:42 pm" or "24 Dec, 9:05 am". */
export function formatWhen(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const time = date.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true });
  const day =
    date.toDateString() === now.toDateString()
      ? "Today"
      : date.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  return `${day}, ${time}`;
}
