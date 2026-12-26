interface Rankable {
  id: string;
  priorityScore: number;
}

interface Link {
  sourceTaskId: string;
  targetTaskId: string;
}

/**
 * Tasks that came out of the same problem sit together on one line.
 * Returns connected groups, most urgent first, both between and inside groups.
 */
export function groupLinkedTasks<T extends Rankable>(tasks: readonly T[], links: readonly Link[]): T[][] {
  const parent = new Map(tasks.map((t) => [t.id, t.id]));
  const find = (id: string): string => {
    const up = parent.get(id);
    if (up === undefined || up === id) return id;
    const root = find(up);
    parent.set(id, root);
    return root;
  };

  for (const link of links) {
    if (!parent.has(link.sourceTaskId) || !parent.has(link.targetTaskId)) continue;
    parent.set(find(link.sourceTaskId), find(link.targetTaskId));
  }

  const groups = new Map<string, T[]>();
  for (const task of [...tasks].sort((a, b) => b.priorityScore - a.priorityScore)) {
    const root = find(task.id);
    const group = groups.get(root);
    if (group) group.push(task);
    else groups.set(root, [task]);
  }
  return [...groups.values()];
}
