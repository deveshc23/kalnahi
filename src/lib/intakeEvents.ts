import type { ProblemEvent } from "./eventStream";
import type { WriteEvent } from "./events";

/** What a new note becomes. */
export interface IntakeResult {
  /** What a voice note was heard as. */
  transcribedText: string | null;
  tasks: Array<{ id: string; title: string }>;
  links: Array<{ id: string }>;
}

/** What KalNahi does with a note. Some of it happens at the same time. */
export type IntakeStageName = "listen" | "read" | "plan" | "weigh";

/**
 * What the browser hears while a note is being worked on. The keys of `write`:
 * `heard`, `paper` (what the document says), `fact.<label>` from the document until all of it is explained, and for each
 * task `<n>.title`, `<n>.step.<m>`, `<n>.detail.<m>`, `<n>.next` and `<n>.message`.
 */
export type IntakeEvent<Workspace = unknown> =
  | { type: "stage"; stage: IntakeStageName; done: boolean }
  | WriteEvent
  | { type: "done"; result: IntakeResult; workspace: Workspace }
  | ProblemEvent;

interface TaskTexts {
  title: string;
  steps: Array<{ title: string; detail: string }>;
  next: string;
  message: string;
}

/** A plan as single texts, so that only the new words travel. */
export function planTexts(plan: { tasks: TaskTexts[] }): Record<string, string> {
  return Object.fromEntries(
    plan.tasks.flatMap(({ title, steps, next, message }, i) => [
      [`${i}.title`, title],
      ...steps.flatMap((step, n) => [
        [`${i}.step.${n}`, step.title],
        [`${i}.detail.${n}`, step.detail],
      ]),
      [`${i}.next`, next],
      [`${i}.message`, message],
    ])
  ) as Record<string, string>;
}

/** The other way round, for the screen. */
export function planFromTexts(texts: Record<string, string>): TaskTexts[] {
  const tasks: TaskTexts[] = [];
  for (let i = 0; texts[`${i}.title`]; i++) {
    const steps: TaskTexts["steps"] = [];
    for (let n = 0; texts[`${i}.step.${n}`]; n++) steps.push({ title: texts[`${i}.step.${n}`]!, detail: texts[`${i}.detail.${n}`] ?? "" });
    tasks.push({ title: texts[`${i}.title`]!, steps, next: texts[`${i}.next`] ?? "", message: texts[`${i}.message`] ?? "" });
  }
  return tasks;
}
