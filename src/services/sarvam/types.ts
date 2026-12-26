import type { SupportedLanguage, TaskCategory } from "@/domain/policyEngine";
import type { PrismScores } from "@/domain/firewall";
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
}

export interface SpeechSynthesizeResult {
  audioBase64: string | null;
  mimeType: string;
  durationMs: number;
  mockFallback: boolean;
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

export interface SarvamAdapterSuite {
  isMock: boolean;
  llm: {
    decomposeTasks(input: {
      text: string;
      language: SupportedLanguage;
      documentContext?: ParsedDocumentResult | null;
      simplicityPref: number;
    }): Promise<TaskDecompositionResult>;
    generateDraft(input: DraftGenerationInput): Promise<DraftGenerationResult>;
    generateCallReply(input: CallReplyInput): Promise<string>;
    generateRepTurn(input: RepSimulatorInput): Promise<string>;
    summarizeCallOutcome(input: {
      taskTitle: string;
      language: SupportedLanguage;
      history: Array<{ speaker: string; text: string }>;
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
    }): Promise<ParsedDocumentResult>;
  };
  speech: {
    transcribe(input: {
      buffer: Buffer;
      fileName: string;
      mimeType: string;
      languageHint: SupportedLanguage;
    }): Promise<SpeechTranscribeResult>;
    synthesize(input: {
      text: string;
      language: SupportedLanguage;
      pace: number;
    }): Promise<SpeechSynthesizeResult>;
  };
  translate: {
    translateText(input: {
      text: string;
      sourceLanguage: SupportedLanguage | "auto";
      targetLanguage: SupportedLanguage;
      mode?: "formal" | "modern-colloquial" | "code-mixed";
    }): Promise<string>;
  };
}
