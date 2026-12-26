"use client";

import { useRef, useState } from "react";
import { FileText, Mic, Paperclip, Square, X } from "lucide-react";
import { button } from "@/components/ui/button";
import { LanguageSelect } from "@/components/ui/LanguageSelect";
import { Notice } from "@/components/ui/Notice";
import { LANGUAGE_NAMES, type SupportedLanguage } from "@/domain/languages";
import { formatClock, useRecorder, type VoiceClip } from "@/hooks/useRecorder";
import { request } from "@/lib/api";
import { shrinkPhoto } from "@/lib/photo";
import { DOCUMENT_TYPES, checkNoteSize, checkUpload } from "@/lib/upload";
import { IntakeProgress, stagesFor, type IntakeStage } from "./IntakeProgress";

const STARTERS = [
  {
    label: "Chase a late refund",
    text: "Swiggy ka ₹2,450 refund 10 din se atka hai aur Friday shaam ka dentist appointment bhi reschedule karna hai",
  },
  {
    label: "Make sense of a bill",
    text: "BESCOM bill mein ₹420 ka surcharge laga hai, samajh nahi aa raha kyun. Due date se pehle clear karna hai.",
  },
  {
    label: "Move a clinic appointment",
    text: "Dr. Kulkarni ka Friday shaam ka appointment Monday subah shift karna hai",
  },
];

export interface IntakeResult {
  /** What a voice note was heard as. */
  transcribedText: string | null;
  tasks: Array<{ id: string; title: string }>;
  links: Array<{ id: string }>;
}

interface IntakeComposerProps {
  language: SupportedLanguage;
  onLanguageChange: (language: SupportedLanguage) => void;
  mockMode: boolean;
  onCreated: (result: IntakeResult) => Promise<void>;
}

export function IntakeComposer({ language, onLanguageChange, mockMode, onCreated }: IntakeComposerProps) {
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [clip, setClip] = useState<VoiceClip | null>(null);
  const [stages, setStages] = useState<IntakeStage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const textRef = useRef<HTMLTextAreaElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const recorder = useRecorder(setClip, () =>
    setError("KalNahi can't use the microphone. Allow it in your browser, or type the note instead.")
  );

  function addFile(next: File | undefined) {
    if (!next) return;
    const problem = checkUpload(next);
    setError(problem);
    if (!problem) setFile(next);
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    addFile(e.dataTransfer.files[0]);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (stages) return;
    if (!text.trim() && !file && !clip) {
      setError("Tell KalNahi one thing first: type it, say it, or add a bill.");
      textRef.current?.focus();
      return;
    }
    setError(null);
    setStages(stagesFor({ voice: Boolean(clip), document: Boolean(file), mockMode }));
    try {
      const page = file && (await shrinkPhoto(file));
      const problem = checkNoteSize(page, clip?.blob ?? null);
      if (problem) throw new Error(problem);
      const form = new FormData();
      form.append("text", text);
      form.append("languageHint", language);
      if (page) form.append("file", page);
      if (clip) form.append("audio", clip.blob, clip.fileName);
      const result = await request<IntakeResult>("/api/intake", { method: "POST", body: form });
      setText("");
      setFile(null);
      setClip(null);
      await onCreated(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't work. Try again.");
    } finally {
      setStages(null);
    }
  }

  return (
    <div>
      <form
        onSubmit={handleSubmit}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
        }}
        onDrop={handleDrop}
        className="relative rounded-lg bg-paper p-5 sm:p-7"
      >
        <div className="flex items-start justify-between gap-4">
          <label htmlFor="intake" className="block pt-1 text-xl font-bold sm:text-2xl">
            What have you been putting off?
          </label>
          <LanguageSelect value={language} onChange={onLanguageChange} label="Your language" className="shrink-0 max-sm:hidden" />
        </div>
        <textarea
          id="intake"
          ref={textRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={3}
          maxLength={4000}
          disabled={Boolean(stages)}
          placeholder={
            language === "hinglish" || language === "hi"
              ? "Swiggy ka ₹2,450 refund 10 din se atka hai, aur Friday ka dentist Monday karna hai."
              : "My ₹2,450 Swiggy refund is 10 days late, and I need to move Friday's dentist to Monday."
          }
          className="mt-4 block w-full resize-none rounded-md bg-wash px-4 py-3 text-lg placeholder:text-ink-3 disabled:opacity-60"
        />

        {(file || clip) && (
          <ul className="mt-3 flex flex-wrap gap-2">
            {file && (
              <Attachment
                icon={<FileText className="size-5 shrink-0" aria-hidden="true" />}
                label={file.name}
                onRemove={() => {
                  setFile(null);
                  if (fileRef.current) fileRef.current.value = "";
                }}
              />
            )}
            {clip && (
              <Attachment
                icon={<Mic className="size-5 shrink-0" aria-hidden="true" />}
                label={`Voice note, ${formatClock(clip.seconds)}`}
                onRemove={() => setClip(null)}
              />
            )}
          </ul>
        )}

        {error && (
          <Notice tone="stop" className="mt-4">
            {error}
          </Notice>
        )}

        {stages ? (
          <div className="mt-6" role="status">
            <IntakeProgress stages={stages} />
          </div>
        ) : (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setError(null);
                if (recorder.recording) recorder.stop();
                else void recorder.start();
              }}
              className={button(recorder.recording ? "stop" : "quiet")}
            >
              {recorder.recording ? (
                <>
                  <Square className="size-4 fill-current" aria-hidden="true" />
                  Stop <span className="tnum">{formatClock(recorder.seconds)}</span>
                </>
              ) : (
                <>
                  <Mic className="size-5" aria-hidden="true" />
                  <span>
                    Speak<span className="max-sm:hidden"> in {LANGUAGE_NAMES[language]}</span>
                  </span>
                </>
              )}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept={DOCUMENT_TYPES.join(",")}
              className="sr-only"
              tabIndex={-1}
              aria-label="Add a bill or photo"
              onChange={(e) => addFile(e.target.files?.[0])}
            />
            <button type="button" onClick={() => fileRef.current?.click()} className={button("quiet")}>
              <Paperclip className="size-5" aria-hidden="true" />
              Add a bill
            </button>
            <LanguageSelect value={language} onChange={onLanguageChange} label="Your language" className="sm:hidden" />
            <button type="submit" className={button("primary", "md", "ml-auto px-6 max-sm:flex-1")}>
              Start today
            </button>
          </div>
        )}

        {dragging && (
          <div className="absolute inset-0 flex items-center justify-center rounded-lg border-4 border-dashed border-ink bg-paper">
            <p className="text-2xl font-bold">Drop the bill here</p>
          </div>
        )}
      </form>

      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1">
        <span className="font-semibold">Or try one:</span>
        {STARTERS.map((s) => (
          <button
            key={s.label}
            type="button"
            disabled={Boolean(stages)}
            onClick={() => {
              setText(s.text);
              setError(null);
              textRef.current?.focus();
            }}
            className="min-h-11 text-left underline decoration-2 underline-offset-4 hover:no-underline disabled:opacity-50"
          >
            {s.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Attachment({ icon, label, onRemove }: { icon: React.ReactNode; label: string; onRemove: () => void }) {
  return (
    <li className="flex min-w-0 max-w-full items-center gap-2 rounded-md bg-wash pl-3 font-semibold">
      {icon}
      <span className="truncate">{label}</span>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${label}`}
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-md hover:bg-rule"
      >
        <X className="size-5" aria-hidden="true" />
      </button>
    </li>
  );
}
