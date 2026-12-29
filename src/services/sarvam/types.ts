import type { SupportedLanguage, TaskCategory } from "@/domain/policyEngine";
import type { PrismScores } from "@/domain/firewall";
import type { NoteRisk, Speaker } from "@/domain/voiceNote";
export { LANGUAGE_TO_BCP47 } from "@/domain/languages";

export interface ParsedDocumentResult {
  docType: "bill" | "notice" | "receipt" | "medical" | "insurance" | "general";
  vendorName: string | null;
  referenceId: string | null;
  amountInr: number | null;
  dueDate: string | null;
  extractedFields: Record<string, string>;
  redFlags: string[];
  plainSummary: string;
  ocrConfidence: number;
  rawTextPreview: string;
}

export interface DecomposedTaskItem {
  tempKey: string;
  title: string;
  category: TaskCategory;
  priorityScore: number;
  stakesScore: number;
  dueDate: string | null;
  vendorName: string | null;
  referenceId: string | null;
  amountInr: number | null;
  steps: Array<{
    title: string;
    descriptionPlain: string;
    stepType: "review_doc" | "send_draft" | "make_call" | "confirm_outcome" | "reminder";
  }>;
  memorySummary: string;
  nextAction: string;
  spokenScript: string;
  /** Null when nobody needs to be written to. */
  draft: {
    channel: "email" | "whatsapp" | "formal_letter";
    subject: string | null;
    body: string;
  } | null;
}

export interface TaskDecompositionResult {
  tasks: DecomposedTaskItem[];
  links: Array<{
    sourceTempKey: string;
    targetTempKey: string;
    relationType: "depends_on" | "shares_entity" | "same_vendor" | "follow_up_for";
    sharedEntity: Record<string, string>;
  }>;
}

/** A plan while it is still being written. It is for the eyes only: nothing in it has been checked yet. */
export interface PlanSoFar {
  tasks: Array<{
    title: string;
    /** Null until it is settled. */
    category: TaskCategory | null;
    steps: Array<{ title: string; detail: string }>;
    /** The one thing to do now. */
    next: string;
    message: string;
  }>;
}

/** What is known about a paper while 105B is still reading it. For the eyes only, too. */
export interface PaperSoFar {
  /** Such as "Total to pay" and "₹18,450". */
  facts: Array<[label: string, value: string]>;
  /** The beginning of `plainSummary`. */
  summary: string;
}

/** Hears a message while it is being written. */
export type DraftProgress = (message: { subject: string; body: string }) => void;

export interface DraftGenerationInput {
  taskTitle: string;
  category: TaskCategory;
  vendorName: string | null;
  referenceId: string | null;
  amountInr: number | null;
  channel: "email" | "whatsapp" | "formal_letter";
  language: SupportedLanguage;
  tone: "collaborative" | "balanced" | "firm";
  simplicityPref: number;
  contextSummary: string;
  /** What the message says now, the person's own changes included. A rewrite starts from it. */
  currentMessage: string | null;
}

export interface DraftGenerationResult {
  subject: string | null;
  body: string;
}

export interface CallReplyInput {
  taskTitle: string;
  category: TaskCategory;
  vendorName: string | null;
  referenceId: string | null;
  amountInr: number | null;
  language: SupportedLanguage;
  negotiationTone: "collaborative" | "balanced" | "firm";
  simplicityPref: number;
  history: Array<{ speaker: "agent" | "rep" | "system"; text: string }>;
  latestRepText: string;
  retentionStallDetected?: boolean;
  sessionAffinityId: string;
}

export interface RepSimulatorInput {
  taskTitle: string;
  category: TaskCategory;
  vendorName: string | null;
  amountInr: number | null;
  language: SupportedLanguage;
  turnNumber: number;
  history: Array<{ speaker: "agent" | "rep" | "system"; text: string }>;
  sessionAffinityId: string;
  /** Hears the line while it is being said. */
  onText?: (soFar: string) => void;
}

export interface SpeechTranscribeResult {
  transcript: string;
  detectedLanguage: SupportedLanguage;
  durationMs: number;
}

export interface DictateResult {
  rawTranscript: string;
  cleanedText: string;
  detectedLanguage: SupportedLanguage;
  corrections: Array<{ heard: string; wrote: string; source: string }>;
  degraded: string | null;
}

export interface SecondOpinionResult {
  modelUsed: string;
  verdict: "agree" | "partial" | "additional_risk";
  confidenceScore: number;
  summary: string;
  additionalFlags: string[];
  recommendedAction: string;
}

/** A finished recording. */
export interface Sound {
  bytes: Uint8Array<ArrayBuffer>;
  mimeType: "audio/wav" | "audio/mpeg";
  seconds: number;
  /** What it was put together from: a sentence or two each. */
  parts?: ReadonlyArray<Pick<Sound, "bytes" | "seconds">>;
}

/** What the demo makes up a message from. */
type AboutTask = Pick<DraftGenerationInput, "category" | "vendorName" | "amountInr">;

/** What the browser needs to join a live line. */
export interface LiveLine {
  /** Signed for one conversation, so the key stays on the server. */
  address: string;
  /** What the browser sends first: the language, KalNahi's first words, and all that the agent may know. */
  hello: Record<string, unknown>;
}

/** Where a search is going on at Sarvam. */
export interface SearchTicket {
  conversationId: string;
  responseId: string;
}

export interface SarvamAdapterSuite {
  isMock: boolean;
  llm: {
    decomposeTasks(input: {
      text: string;
      language: SupportedLanguage;
      documentContext?: ParsedDocumentResult | null;
      simplicityPref: number;
      onProgress?: (plan: PlanSoFar) => void;
    }): Promise<TaskDecompositionResult>;
    generateDraft(input: DraftGenerationInput & { onProgress?: DraftProgress }): Promise<DraftGenerationResult>;
    generateCallReply(input: CallReplyInput): Promise<string>;
    generateRepTurn(input: RepSimulatorInput): Promise<string>;
    /** Says one line of a call again, in the language of the side that listens. */
    interpretLine(input: {
      text: string;
      speaker: "agent" | "rep";
      otherSide: string | null;
      language: SupportedLanguage;
    }): Promise<string>;
    summarizeCallOutcome(input: {
      taskTitle: string;
      language: SupportedLanguage;
      /** `stopped` marks a line that KalNahi didn't answer until the person had decided. */
      history: Array<{ speaker: string; text: string; stopped?: boolean }>;
    }): Promise<{ outcomeSummary: string }>;
  };
  tokenFactory: {
    secondOpinionAudit(input: {
      taskTitle: string;
      vendorName: string | null;
      amountInr: number | null;
      existingSummary: string;
      existingRedFlags: string[];
      language: SupportedLanguage;
    }): Promise<SecondOpinionResult>;
  };
  dictate: {
    cleanTranscribe(input: {
      buffer: Buffer;
      fileName: string;
      mimeType: string;
      languageHint: SupportedLanguage;
    }): Promise<DictateResult>;
  };
  prism: {
    scoreTaskStakes(input: {
      text: string;
      category: TaskCategory;
      hasDocument: boolean;
    }): Promise<{ stakesScore: number; urgencyScore: number; complexityScore: number }>;
    evaluateCallTurn(input: {
      utterance: string;
      speaker: "rep" | "agent";
      taskGoal: string;
    }): Promise<PrismScores>;
  };
  documentAi: {
    parseAndExtract(input: {
      buffer: Buffer;
      fileName: string;
      mimeType: string;
      language: SupportedLanguage;
      /** The language to explain it in, if that is still being found out. The pages are read meanwhile. */
      explainIn?: Promise<SupportedLanguage>;
      onProgress?: (paper: PaperSoFar) => void;
    }): Promise<ParsedDocumentResult>;
  };
  speech: {
    transcribe(input: {
      buffer: Buffer;
      fileName: string;
      mimeType: string;
      languageHint: SupportedLanguage;
    }): Promise<SpeechTranscribeResult>;
    /** KalNahi's voice while it is being made. Null when there is none, and the browser's own voice has to read. */
    stream(input: {
      text: string;
      language: SupportedLanguage;
      pace: number;
      signal?: AbortSignal;
    }): Promise<ReadableStream<Uint8Array> | null>;
  };
  translate: {
    translateText(input: {
      text: string;
      sourceLanguage: SupportedLanguage | "auto";
      targetLanguage: SupportedLanguage;
      mode?: "formal" | "modern-colloquial" | "code-mixed";
    }): Promise<string>;
  };
  /** An agent that looks for a company's own page. It takes half a minute, so the answer is picked up later. */
  companySearch: {
    start(input: { company: string; purpose: "complaint" | "booking" }): Promise<SearchTicket>;
    /** What the agent picked, and all that its searches showed. Null while it is still looking. */
    answer(ticket: SearchTicket): Promise<{ picked: string[]; results: string[] } | null>;
    /** Removes the question and the answer at Sarvam. Never fails. */
    forget(ticket: SearchTicket): Promise<void>;
  };
  /** A message as a voice note in the person's own voice, which Sarvam copies from a few lines that they read aloud. */
  voiceNote: {
    /** What the person says, short enough to listen to. Every number in it is from the message. */
    write(input: { message: string; language: SupportedLanguage; speaker: Speaker; task: AboutTask }): Promise<string>;
    /** The same in a language that they know. */
    translate(input: { words: string; language: SupportedLanguage; task: AboutTask }): Promise<string>;
    /** The same words as the voice needs them, and their language: Hinglish becomes Hindi letters. */
    spell(input: { words: string; language: SupportedLanguage }): Promise<{ words: string; language: SupportedLanguage }>;
    /** How sure Prism is that it does what scams do. NaN when it doesn't answer. */
    judge(words: string): Promise<NoteRisk>;
    /** What Saaras hears, in the letters that KalNahi writes: Hinglish in Latin ones. Or what it means in English. */
    hear(input: { sound: Sound; language: SupportedLanguage; inEnglish?: boolean }): Promise<string>;
    /** Says the words in the voice of a recording. Nothing is saved: Sarvam gets the recording with the words. */
    say(input: { words: string; language: SupportedLanguage; voice: Sound }): Promise<Sound>;
  };
  /** A live voice that stays with somebody while they do one step. Sarvam runs the talk, and the app acts on it. */
  companion: {
    /** Null when there is only the script. */
    open(input: { greeting: string; briefing: string; language: SupportedLanguage }): Promise<LiveLine | null>;
    /** How sure Prism is that an answer says that the step is done, or that they don't want to do it now. */
    hear(input: { step: string; asked: string; said: string }): Promise<{ done: number; later: number }>;
  };
}
