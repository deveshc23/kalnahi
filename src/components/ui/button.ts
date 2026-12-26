import { cn } from "@/lib/utils";

type Variant = "primary" | "quiet" | "stop" | "onStop" | "text";
type Size = "md" | "lg";

const BASE =
  "inline-flex items-center justify-center gap-2 rounded-md font-semibold leading-tight transition-colors disabled:cursor-not-allowed disabled:opacity-45";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-ink text-white hover:bg-ink-2",
  quiet: "bg-wash text-ink hover:bg-rule",
  stop: "bg-stop text-white hover:bg-stop-deep",
  onStop: "bg-white text-ink hover:bg-stop-wash",
  text: "text-ink underline decoration-2 underline-offset-4 hover:decoration-board-deep",
};

const SIZES: Record<Size, string> = {
  md: "min-h-11 px-4 py-2 text-base",
  lg: "min-h-14 px-6 py-3 text-lg",
};

/** Class names for a button, so links and buttons can look the same. */
export function button(variant: Variant = "primary", size: Size = "md", className?: string): string {
  return cn(BASE, VARIANTS[variant], variant === "text" ? "min-h-11 text-base" : SIZES[size], className);
}
