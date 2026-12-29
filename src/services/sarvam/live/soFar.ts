import { isClosed, type PartialJson } from "@/lib/partialJson";
import type { PaperSoFar, PlanSoFar } from "../types";
import { CATEGORY } from "./answers";

/**
 * What people may see of an answer that 105B is still writing. It is only shown: what is saved goes through `answers.ts`
 * once all of it is there.
 */

type Repair = (text: string) => string;
type Fields = Record<string, unknown>;

const fields = (value: unknown): Fields => (typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Fields) : {});
const items = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const words = (value: unknown, repair: Repair) => (typeof value === "string" ? repair(value).trim() : "");
/** A finished message has no blanks such as [Your Name], so none is shown either. */
const withoutBlanks = (text: string) => text.split("[")[0]!.trimEnd();

const tasksIn = (part: PartialJson) => items(fields(part.value).tasks);

export function planSoFar(part: PartialJson, { most, withMessage, repair }: { most: number; withMessage: boolean; repair: Repair }): PlanSoFar {
  return {
    tasks: tasksIn(part)
      .slice(0, most)
      .map((raw, i) => {
        const task = fields(raw);
        return {
          title: words(task.title, repair),
          category: "category" in task && isClosed(part, ["tasks", i, "category"]) ? CATEGORY.parse(task.category) : null,
          steps: items(task.steps)
            .map((step) => ({ title: words(fields(step).title, repair), detail: words(fields(step).descriptionPlain, repair) }))
            .filter((step) => step.title),
          next: words(task.nextAction, repair),
          message: withMessage ? withoutBlanks(words(fields(task.draft).body, repair)) : "",
        };
      }),
  };
}

/** The tasks that 105B is through with, as it wrote them. */
export const closedTasks = (part: PartialJson, repair: Repair): unknown[] =>
  tasksIn(part)
    .filter((_, i) => isClosed(part, ["tasks", i]))
    .map((task) => JSON.parse(JSON.stringify(task), (_, value: unknown) => (typeof value === "string" ? repair(value) : value)) as unknown);

export function messageSoFar({ value }: PartialJson, repair: Repair, blanksAllowed = false) {
  const { subject, body } = fields(value);
  const text = words(body, repair);
  return { subject: words(subject, repair), body: blanksAllowed ? text : withoutBlanks(text) };
}

/** Only the facts that are written out in full. Of the explanation only the first sentence: which one follows is settled at the end. */
export function paperSoFar(part: PartialJson, repair: Repair): PaperSoFar {
  const { extractedFields, whatItIs } = fields(part.value);
  return {
    facts: Object.entries(fields(extractedFields)).flatMap(([label, value]): PaperSoFar["facts"] =>
      (typeof value === "string" || typeof value === "number") && isClosed(part, ["extractedFields", label]) && !/^(null|none|n\/a|unknown|)$/i.test(String(value).trim())
        ? [[label, repair(String(value))]]
        : []
    ),
    summary: words(whatItIs, repair),
  };
}
