import { cn } from "@/lib/utils";

/** Marks a task that came with the app, so nobody takes it for their own. */
export function SampleTag({ className }: { className?: string }) {
  return <span className={cn("rounded-sm bg-wash px-2 py-0.5 font-semibold", className)}>Sample</span>;
}
