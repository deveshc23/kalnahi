"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface VoiceClip {
  blob: Blob;
  fileName: string;
  seconds: number;
}

/** Records one clip from the microphone. Safari records MP4 and others WebM, so the clip keeps its real type. */
export function useRecorder(onClip: (clip: VoiceClip) => void, onUnavailable: () => void) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const callbacks = useRef({ onClip, onUnavailable });

  useEffect(() => {
    callbacks.current = { onClip, onUnavailable };
  }, [onClip, onUnavailable]);

  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [recording]);

  useEffect(
    () => () => {
      const recorder = recorderRef.current;
      if (!recorder) return;
      recorder.onstop = null;
      if (recorder.state !== "inactive") recorder.stop();
      recorder.stream.getTracks().forEach((t) => t.stop());
    },
    []
  );

  const start = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      const startedAt = Date.now();
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const type = (recorder.mimeType || "audio/webm").split(";")[0] ?? "audio/webm";
        const extension = type === "audio/mp4" ? "m4a" : type === "audio/ogg" ? "ogg" : "webm";
        callbacks.current.onClip({
          blob: new Blob(chunks, { type }),
          fileName: `voice.${extension}`,
          seconds: Math.max(1, Math.round((Date.now() - startedAt) / 1000)),
        });
      };
      recorder.start();
      recorderRef.current = recorder;
      setSeconds(0);
      setRecording(true);
    } catch {
      callbacks.current.onUnavailable();
    }
  }, []);

  const stop = useCallback(() => {
    recorderRef.current?.stop();
    setRecording(false);
  }, []);

  return { recording, seconds, start, stop };
}

export function formatClock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
