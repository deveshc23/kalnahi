import Link from "next/link";
import { Struck } from "@/components/ui/Struck";
import { RELATION_LABELS } from "@/domain/plainLanguage";
import { isSample } from "@/domain/samples";
import { groupLinkedTasks } from "@/domain/taskGroups";
import { cn } from "@/lib/utils";
import { SampleTag } from "./SampleTag";
import { TaskCard } from "./TaskCard";
import { parseJson, type Task, type Workspace } from "./types";

interface TaskBoardProps {
  data: Workspace;
  /** Tasks made just now. They come first, so the answer to "Start today" is the first thing you see. */
  newIds: ReadonlySet<string>;
  onSilent: (message: string) => void;
}

/** Tasks from the same problem share one unbroken line; unrelated tasks each get their own. */
export function TaskBoard({ data, newIds, onSilent }: TaskBoardProps) {
  const open = data.tasks.filter((t) => t.status !== "done");
  const finished = data.tasks.filter((t) => t.status === "done");
  const isNew = (group: Task[]) => group.some((t) => newIds.has(t.id));
  const groups = groupLinkedTasks(open, data.links).sort((a, b) => Number(isNew(b)) - Number(isNew(a)));
  const memories = new Map(data.memoryCards.map((m) => [m.taskId, m]));
  const { density } = data.uiPolicy;
  const guided = density === "guided";

  return (
    <>
      <div className={cn("grid gap-x-8 gap-y-10", !guided && "md:grid-cols-2 lg:grid-cols-3")}>
        {groups.map((group) => (
          <div
            key={group.map((t) => t.id).join()}
            className={cn("flex flex-col", !guided && group.length === 2 && "md:col-span-2", !guided && group.length > 2 && "md:col-span-2 lg:col-span-3")}
          >
            <p className={cn("mb-2 min-h-7 text-ink-2", group.length === 1 && !isNew(group) && (guided ? "hidden" : "max-md:hidden"))}>
              {isNew(group) && <strong className="mr-2 font-bold text-ink">Just added.</strong>}
              {group.length > 1 && (
                <>
                  <strong className="font-semibold text-ink">Linked.</strong> {linkNote(group, data)}
                </>
              )}
            </p>
            <div
              className={cn(
                "grid flex-1",
                !guided && group.length === 2 && "md:grid-cols-2",
                !guided && group.length > 2 && "md:grid-cols-2 lg:grid-cols-3"
              )}
            >
              {group.map((task) => (
                <TaskCard
                  key={task.id}
                  task={task}
                  steps={data.stepCounts[task.id] ?? { total: 0, done: 0 }}
                  memory={memories.get(task.id)}
                  vendorNote={group.length === 1 ? data.vendorPatterns[task.id]?.label : undefined}
                  density={density}
                  onSilent={onSilent}
                />
              ))}
            </div>
          </div>
        ))}
      </div>

      {finished.length > 0 && (
        <section className="mt-12" aria-labelledby="finished-title">
          <h2 id="finished-title" className="text-2xl">
            Finished
          </h2>
          <ul className="mt-3 divide-y divide-rule border-y border-rule">
            {finished.map((task) => (
              <li key={task.id}>
                <Link href={`/tasks/${task.id}`} className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1 py-2 text-lg text-ink-2 hover:text-ink">
                  <Struck on className="inline-block">
                    {task.title}
                  </Struck>
                  {isSample(task) && <SampleTag className="text-base" />}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function linkNote(group: Task[], data: Workspace): string {
  const ids = new Set(group.map((t) => t.id));
  const link = data.links.find((l) => ids.has(l.sourceTaskId) && ids.has(l.targetTaskId));
  if (!link) return "";
  const note = parseJson<{ contextNote?: unknown }>(link.sharedEntityJson, {}).contextNote;
  const text = typeof note === "string" && note.trim() ? note.trim() : (RELATION_LABELS[link.relationType] ?? "These belong together");
  return /[.!?]$/.test(text) ? text : `${text}.`;
}
