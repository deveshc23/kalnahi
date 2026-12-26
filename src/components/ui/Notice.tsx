import { AlertTriangle, Check, CircleSlash } from "lucide-react";
import { cn } from "@/lib/utils";

interface NoticeProps {
  tone: "stop" | "ask" | "done";
  children: React.ReactNode;
  className?: string;
}

const TONES = {
  stop: { box: "bg-stop-wash", icon: CircleSlash, mark: "text-stop" },
  ask: { box: "bg-board", icon: AlertTriangle, mark: "text-ink" },
  done: { box: "bg-go-wash", icon: Check, mark: "text-go" },
} as const;

export function Notice({ tone, children, className }: NoticeProps) {
  const { box, icon: Icon, mark } = TONES[tone];
  return (
    <div role={tone === "stop" ? "alert" : "status"} className={cn("flex items-start gap-3 rounded-md px-4 py-3", box, className)}>
      <Icon className={cn("mt-1 size-5 shrink-0", mark)} aria-hidden="true" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
