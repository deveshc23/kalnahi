"use client";

import { useLayoutEffect } from "react";
import { flushSync } from "react-dom";
import type { ComputedUiPolicy } from "@/domain/policyEngine";

/**
 * Applies what KalNahi has learned to the whole page: text size (every size is in rem),
 * letter width, and a `data-density` hook for layout.
 */
export function useAdaptivePolicy(policy: ComputedUiPolicy | null | undefined): void {
  const fontScale = policy?.fontScale;
  const density = policy?.density;

  useLayoutEffect(() => {
    if (fontScale === undefined || density === undefined) return;
    const root = document.documentElement;
    root.style.setProperty("--font-scale", String(fontScale));
    root.dataset.density = density;
  }, [fontScale, density]);
}

/** Cross-fades between two layouts when the browser can, so an adaptation reads as one change. */
export function withTransition(update: () => void): void {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduced || typeof document.startViewTransition !== "function") {
    update();
    return;
  }
  const transition = document.startViewTransition(() => flushSync(update));
  // The update has happened either way; a resize or a new transition may skip only the animation.
  transition.ready.catch(() => undefined);
  transition.finished.catch(() => undefined);
}
