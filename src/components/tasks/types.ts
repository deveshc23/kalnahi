import type { ComputedUiPolicy, PolicyWeights, TaskCategory } from "@/domain/policyEngine";
import type { SupportedLanguage } from "@/domain/languages";

export interface Task {
  id: string;
  title: string;
  category: TaskCategory;
  status: "intake" | "ready" | "in_progress" | "awaiting_external" | "blocked_safety" | "done";
  priorityScore: number;
  stakesScore: number;
  /** The note it was made from. */
  originalInputText: string;
  dueDate: string | null;
  vendorName: string | null;
  referenceId: string | null;
  amountInr: number | null;
  snoozeCount: number;
}

export interface TaskLink {
  id: string;
  sourceTaskId: string;
  targetTaskId: string;
  relationType: string;
  sharedEntityJson: string;
}

export interface MemoryCard {
  taskId: string;
  lastSummary: string;
  nextAction: string;
  spokenScript: string;
  spokenLanguage: SupportedLanguage;
}

export interface TaskStep {
  id: string;
  stepOrder: number;
  title: string;
  descriptionPlain: string;
  stepType: "review_doc" | "send_draft" | "make_call" | "confirm_outcome" | "reminder";
  isCompleted: number;
}

export interface TaskDocument {
  id: string;
  docType: string;
  fileNameSanitized: string;
  plainSummary: string;
  extractedJson: string;
  redFlagsJson: string;
  ocrConfidence: number;
}

export interface Draft {
  id: string;
  channel: "email" | "whatsapp" | "formal_letter";
  language: SupportedLanguage;
  tone: string;
  subject: string | null;
  body: string;
  wasUserEdited: number;
}

export interface Workspace {
  mockMode: boolean;
  weights: PolicyWeights;
  uiPolicy: ComputedUiPolicy;
  tasks: Task[];
  links: TaskLink[];
  memoryCards: MemoryCard[];
  stepCounts: Record<string, { total: number; done: number }>;
  vendorPatterns: Record<string, { count: number; totalAmount: number; label: string }>;
  recentFeedback: Array<{ reason: string }>;
}

export interface TaskDetail {
  task: Task;
  steps: TaskStep[];
  documents: TaskDocument[];
  drafts: Draft[];
  memoryCard: MemoryCard | null;
  /** Newest first. */
  calls: Array<{ id: string; status: "active" | "ended"; outcomeSummary: string | null; endedAt: string | null }>;
  links: Array<TaskLink & { relatedTask: Pick<Task, "id" | "title" | "category" | "status"> | null }>;
  vendorHistory: { count: number; relatedTitles: string[]; totalRedFlagsInSession: number } | null;
  weights: PolicyWeights;
  uiPolicy: ComputedUiPolicy;
  recentFeedback: Array<{ taskId: string | null; reason: string }>;
}

/** Stored JSON can come from a model, so a bad value becomes the fallback instead of a crash. */
export function parseJson<T>(json: string | null | undefined, fallback: T): T {
  if (!json) return fallback;
  try {
    return (JSON.parse(json) as T) ?? fallback;
  } catch {
    return fallback;
  }
}
