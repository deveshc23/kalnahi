"use client";

import { useState } from "react";
import { Check, Copy, Mail, MessageCircle, ThumbsDown, ThumbsUp } from "lucide-react";
import { button } from "@/components/ui/button";
import { LanguageSelect } from "@/components/ui/LanguageSelect";
import { Notice } from "@/components/ui/Notice";
import { LANGUAGE_NAMES, LANGUAGE_TO_BCP47, type SupportedLanguage } from "@/domain/languages";
import type { Draft } from "./types";

interface DraftEditorProps {
  draft: Draft;
  taskTitle: string;
  busy: boolean;
  onSave: (body: string) => Promise<void>;
  onRewrite: (language: SupportedLanguage) => Promise<void>;
  onRate: (helpful: boolean) => void;
  /** Present when there is an unfinished "send it" step to tick off. */
  onSent?: () => void;
}

/** Mount with `key={draft.id}` so a new draft starts from its own text. */
export function DraftEditor({ draft, taskTitle, busy, onSave, onRewrite, onRate, onSent }: DraftEditorProps) {
  const [body, setBody] = useState(draft.body);
  const [copied, setCopied] = useState(false);
  const [opened, setOpened] = useState(false);
  const [pendingLanguage, setPendingLanguage] = useState<SupportedLanguage | null>(null);
  const edited = body !== draft.body;

  const whatsapp = (
    <a
      key="whatsapp"
      href={`https://wa.me/?text=${encodeURIComponent(body)}`}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => setOpened(true)}
      className={button(draft.channel === "whatsapp" ? "primary" : "quiet")}
    >
      <MessageCircle className="size-5" aria-hidden="true" />
      Open in WhatsApp
    </a>
  );
  const email = (
    <a
      key="email"
      href={`mailto:?subject=${encodeURIComponent(draft.subject ?? taskTitle)}&body=${encodeURIComponent(body)}`}
      onClick={() => setOpened(true)}
      className={button(draft.channel === "whatsapp" ? "quiet" : "primary")}
    >
      <Mail className="size-5" aria-hidden="true" />
      Open in email
    </a>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-ink-2">Change anything. KalNahi learns your style when you save.</p>
        <LanguageSelect
          label="Language of the message"
          value={draft.language}
          disabled={busy}
          onChange={(language) => (edited ? setPendingLanguage(language) : void onRewrite(language))}
        />
      </div>

      {pendingLanguage && (
        <Notice tone="ask">
          <p>Rewriting it in {LANGUAGE_NAMES[pendingLanguage]} will replace your changes.</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <button type="button" className={button("primary")} onClick={() => void onRewrite(pendingLanguage)}>
              Rewrite it
            </button>
            <button type="button" className={button("quiet")} onClick={() => setPendingLanguage(null)}>
              Keep mine
            </button>
          </div>
        </Notice>
      )}

      {draft.subject && draft.channel !== "whatsapp" && (
        <p>
          <span className="text-ink-2">Subject: </span>
          <span className="font-semibold">{draft.subject}</span>
        </p>
      )}

      <textarea
        aria-label="Message"
        value={body}
        onChange={(e) => setBody(e.target.value)}
        lang={draft.language === "hinglish" ? "hi-Latn" : LANGUAGE_TO_BCP47[draft.language]}
        rows={Math.min(14, Math.max(5, body.split("\n").length + Math.ceil(body.length / 90)))}
        disabled={busy}
        className="block w-full resize-y rounded-md bg-wash px-4 py-3 disabled:opacity-60"
      />

      <div className="flex flex-wrap gap-3">
        {draft.channel === "whatsapp" ? [whatsapp, email] : [email, whatsapp]}
        <button
          type="button"
          className={button("quiet")}
          onClick={async () => {
            await navigator.clipboard.writeText(body);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }}
        >
          {copied ? <Check className="size-5" aria-hidden="true" /> : <Copy className="size-5" aria-hidden="true" />}
          {copied ? "Copied" : "Copy"}
        </button>
        {edited && (
          <button type="button" disabled={busy || !body.trim()} className={button("quiet")} onClick={() => void onSave(body)}>
            Save my changes
          </button>
        )}
      </div>

      {opened && onSent && (
        <Notice tone="ask">
          <p>Did you send it?</p>
          <button type="button" className={button("primary", "md", "mt-3")} onClick={onSent}>
            Yes, tick it off
          </button>
        </Notice>
      )}

      <div className="flex items-center gap-1 text-ink-2">
        <span className="mr-1">Is this message right?</span>
        <button type="button" onClick={() => onRate(true)} aria-label="Yes, it helps" className="inline-flex size-11 items-center justify-center rounded-md hover:bg-wash hover:text-ink">
          <ThumbsUp className="size-5" aria-hidden="true" />
        </button>
        <button type="button" onClick={() => onRate(false)} aria-label="No, it doesn't help" className="inline-flex size-11 items-center justify-center rounded-md hover:bg-wash hover:text-ink">
          <ThumbsDown className="size-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
