"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { MARK, WORDMARK } from "@/components/brand/mark";
import { button } from "@/components/ui/button";
import { Notice } from "@/components/ui/Notice";
import { request } from "@/lib/api";
import { cn } from "@/lib/utils";

/** In the header the logo hangs from the page's own top line, the way Hindi letters hang from theirs. */
function HangingLogo() {
  const nameScale = 0.66;
  const nameX = MARK.width + 62;
  return (
    <svg
      viewBox={`0 0 ${nameX + WORDMARK.width * nameScale} ${MARK.height}`}
      className="block h-(--mark) w-auto overflow-visible"
      role="img"
      aria-label="KalNahi, all tasks"
    >
      <path d={MARK.letters} />
      <path d={MARK.strike} className="fill-stop" />
      <path
        d={WORDMARK.letters}
        transform={`translate(${nameX} ${MARK.height * (1 - nameScale)}) scale(${nameScale})`}
      />
    </svg>
  );
}

interface AppHeaderProps {
  /** Unknown until the first response arrives. */
  mockMode: boolean | null;
  onSessionPurged?: () => void;
  /** On phones, keep only the top line and give the screen to the page. */
  slim?: boolean;
}

export function AppHeader({ mockMode, onSessionPurged, slim = false }: AppHeaderProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [erasing, setErasing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function eraseEverything() {
    setErasing(true);
    setError(null);
    try {
      await request("/api/session", { method: "DELETE" });
      dialogRef.current?.close();
      if (onSessionPurged) onSessionPurged();
      else window.location.href = "/";
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nothing was erased. Try again.");
    } finally {
      setErasing(false);
    }
  }

  return (
    <header className="[--mark:2.25rem] sm:[--mark:3.1rem]">
      {/* As thick as the logo's own top line, so the two become one. */}
      <div className="h-[calc(var(--mark)*0.1926)] bg-ink" aria-hidden="true" />
      <div className={cn(
          "mx-auto flex max-w-6xl items-start justify-between gap-3 px-4 pb-3 sm:px-6 sm:pb-5",
          slim && "max-lg:hidden"
        )}>
        <Link href="/" className="-mt-[calc(var(--mark)*0.1926)] shrink-0">
          <HangingLogo />
        </Link>

        <nav aria-label="Main" className="-mr-3 flex items-center sm:gap-3 sm:pt-1">
          {mockMode !== null && (
            <span
              className="inline-flex min-h-11 items-center gap-2 px-2 text-sm font-semibold"
              title={
                mockMode
                  ? "Calls and replies are scripted here, and no Sarvam credits are used."
                  : "Connected to Sarvam AI. Calls, reading and voice use real credits."
              }
            >
              <span
                className={cn("size-2.5 rounded-full", mockMode ? "border-2 border-ink" : "bg-go")}
                aria-hidden="true"
              />
              <span className="sm:hidden">{mockMode ? "Demo" : "Live"}</span>
              <span className="hidden sm:inline">{mockMode ? "Demo simulation" : "Live on Sarvam"}</span>
            </span>
          )}
          <Link
            href="/insights"
            className="hidden min-h-11 items-center rounded-md px-2 text-sm font-semibold hover:bg-wash sm:inline-flex"
          >
            What it has learned
          </Link>
          <button
            type="button"
            onClick={() => dialogRef.current?.showModal()}
            className="inline-flex size-11 items-center justify-center rounded-md hover:bg-wash"
            aria-label="Erase my data"
            title="Erase my data"
          >
            <Trash2 className="size-5" aria-hidden="true" />
          </button>
        </nav>
      </div>

      <dialog
        ref={dialogRef}
        aria-labelledby="erase-title"
        className="m-auto w-[min(92vw,30rem)] rounded-lg p-6 backdrop:bg-black/60 sm:p-8"
      >
        <h2 id="erase-title" className="text-2xl">
          Erase everything?
        </h2>
        <p className="mt-3">
          This deletes your tasks, messages, call records and everything KalNahi has learned about you. You can&apos;t
          undo it. You&apos;ll start again with the three sample tasks.
        </p>
        {error && (
          <Notice tone="stop" className="mt-4">
            {error}
          </Notice>
        )}
        <div className="mt-6 flex flex-wrap gap-3">
          <button type="button" onClick={() => void eraseEverything()} disabled={erasing} className={button("stop")}>
            {erasing ? "Erasing" : "Erase everything"}
          </button>
          <button type="button" onClick={() => dialogRef.current?.close()} className={button("quiet")}>
            Keep it
          </button>
        </div>
      </dialog>
    </header>
  );
}
