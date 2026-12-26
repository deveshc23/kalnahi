import { percent } from "@/domain/plainLanguage";

interface PreferenceLineProps {
  label: string;
  low: string;
  high: string;
  value: number;
}

/** One learned preference: a marker on a line between two named ends. */
export function PreferenceLine({ label, low, high, value }: PreferenceLineProps) {
  return (
    <div role="group" aria-label={`${label}: ${percent(value)} of the way from ${low} to ${high}`}>
      <p className="flex items-baseline justify-between gap-3">
        <span className="font-semibold">{label}</span>
        <span className="tnum text-sm text-ink-2" aria-hidden="true">
          {percent(value)}
        </span>
      </p>
      <div className="relative my-2 h-4">
        <span className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 bg-rule" />
        <span
          className="absolute top-0 h-4 w-1.5 -translate-x-1/2 bg-ink transition-[left] duration-700"
          style={{ left: percent(value) }}
        />
      </div>
      <p className="flex justify-between text-sm text-ink-2" aria-hidden="true">
        <span>{low}</span>
        <span>{high}</span>
      </p>
    </div>
  );
}
