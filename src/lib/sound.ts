"use client";

/**
 * Lightweight zero-asset Web Audio tactile sound cues (inspired by david-hckh.com).
 * Respects user mute toggle silently and degrades gracefully if AudioContext is blocked.
 */
function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  try {
    return new Ctx();
  } catch {
    return null;
  }
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  volume: number,
  type: OscillatorType = "sine"
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
  gain.gain.setValueAtTime(0.0001, ctx.currentTime + startOffset);
  gain.gain.exponentialRampToValueAtTime(volume, ctx.currentTime + startOffset + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + startOffset + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(ctx.currentTime + startOffset);
  osc.stop(ctx.currentTime + startOffset + duration + 0.02);
}

export function playSoundCue(kind: "safe" | "confirm" | "block" | "resolved", muted: boolean) {
  if (muted) return;
  const ctx = getCtx();
  if (!ctx) return;

  if (kind === "safe") {
    playTone(ctx, 520, 0, 0.1, 0.04, "sine");
  } else if (kind === "confirm") {
    playTone(ctx, 440, 0, 0.12, 0.055, "triangle");
    playTone(ctx, 440, 0.16, 0.12, 0.045, "triangle");
  } else if (kind === "block") {
    playTone(ctx, 260, 0, 0.16, 0.08, "sawtooth");
    playTone(ctx, 195, 0.18, 0.28, 0.08, "sawtooth");
  } else if (kind === "resolved") {
    playTone(ctx, 440, 0, 0.14, 0.045, "sine");
    playTone(ctx, 554.37, 0.1, 0.16, 0.045, "sine");
    playTone(ctx, 659.25, 0.2, 0.28, 0.05, "sine");
  }
}
