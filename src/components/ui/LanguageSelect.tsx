import { ChevronDown } from "lucide-react";
import { LANGUAGE_OPTIONS, type SupportedLanguage } from "@/domain/languages";
import { cn } from "@/lib/utils";

interface LanguageSelectProps {
  value: SupportedLanguage;
  onChange: (language: SupportedLanguage) => void;
  label: string;
  disabled?: boolean;
  className?: string;
}

/**
 * A native select under a drawn face. The face shows only the chosen language, so the browser
 * downloads one script's font instead of all ten just to measure the option list.
 */
export function LanguageSelect({ value, onChange, label, disabled, className }: LanguageSelectProps) {
  const selected = LANGUAGE_OPTIONS.find((l) => l.code === value);
  return (
    <span
      className={cn(
        "relative inline-flex min-h-11 items-center gap-2 rounded-md bg-wash py-2 pl-4 pr-3 font-semibold hover:bg-rule",
        "has-[select:focus-visible]:outline-3 has-[select:focus-visible]:outline-offset-3 has-[select:focus-visible]:outline-ink",
        disabled && "opacity-45",
        className
      )}
    >
      <span aria-hidden="true">{selected?.label}</span>
      <ChevronDown className="size-5" aria-hidden="true" />
      <select
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value as SupportedLanguage)}
        className="absolute inset-0 w-full cursor-pointer text-base opacity-0 disabled:cursor-not-allowed"
        style={{ fontFamily: "system-ui, sans-serif" }}
      >
        {LANGUAGE_OPTIONS.map((l) => (
          <option key={l.code} value={l.code}>
            {l.isScheduledIndianLanguage ? `${l.label} (${l.englishName})` : l.label}
          </option>
        ))}
      </select>
    </span>
  );
}
