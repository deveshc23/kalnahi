import { and, asc, desc, eq } from "drizzle-orm";
import { getDb, ensureSchema } from "@/db";
import {
  adaptationProfiles,
  callSessions,
  callTurns,
  documents,
  drafts,
  feedbackEvents,
  firewallEvents,
  memoryCards,
  sessions,
  taskLinks,
  taskSteps,
  tasks,
} from "@/db/schema";
import {
  DEFAULT_POLICY_WEIGHTS,
  applyFeedbackSignal,
  computeUiPolicy,
  type FeedbackSignalType,
  type PolicyWeights,
  type SupportedLanguage,
  type TaskCategory,
} from "@/domain/policyEngine";
import { newId, nowIso } from "@/lib/utils";

function rowToWeights(row?: typeof adaptationProfiles.$inferSelect): PolicyWeights {
  if (!row) return { ...DEFAULT_POLICY_WEIGHTS };
  return {
    simplicityPref: row.simplicityPref,
    voicePref: row.voicePref,
    safetyStrictness: row.safetyStrictness,
    assertivenessPref: row.assertivenessPref,
    preferredLanguage: row.preferredLanguage as SupportedLanguage,
    sampleCount: row.sampleCount,
  };
}

export async function getPolicyWeights(sessionId: string, category: TaskCategory | "global" = "global"): Promise<PolicyWeights> {
  await ensureSchema();
  const db = getDb();
  const specific = await db
    .select()
    .from(adaptationProfiles)
    .where(and(eq(adaptationProfiles.sessionId, sessionId), eq(adaptationProfiles.taskCategory, category)))
    .limit(1);

  if (specific[0]) return rowToWeights(specific[0]);

  const global = await db
    .select()
    .from(adaptationProfiles)
    .where(and(eq(adaptationProfiles.sessionId, sessionId), eq(adaptationProfiles.taskCategory, "global")))
    .limit(1);

  return rowToWeights(global[0]);
}

export async function recordFeedbackAndAdapt(params: {
  sessionId: string;
  taskId?: string | null;
  category?: TaskCategory | "global";
  signalType: FeedbackSignalType;
  language?: SupportedLanguage;
  editedShorter?: boolean;
}) {
  await ensureSchema();
  const db = getDb();
  const ts = nowIso();
  const targetCat = params.category ?? "global";

  const current = await getPolicyWeights(params.sessionId, targetCat);
  const { nextWeights, reason, signalValue } = applyFeedbackSignal(current, params.signalType, {
    language: params.language,
    editedShorter: params.editedShorter,
  });

  // Update both the specific category profile and global profile (keep global coherent for new tasks)
  for (const cat of new Set<string>(["global", targetCat])) {
    const existing = await db
      .select()
      .from(adaptationProfiles)
      .where(and(eq(adaptationProfiles.sessionId, params.sessionId), eq(adaptationProfiles.taskCategory, cat)))
      .limit(1);

    if (existing[0]) {
      await db
        .update(adaptationProfiles)
        .set({
          simplicityPref: nextWeights.simplicityPref,
          voicePref: nextWeights.voicePref,
          safetyStrictness: nextWeights.safetyStrictness,
          assertivenessPref: nextWeights.assertivenessPref,
          preferredLanguage: nextWeights.preferredLanguage,
          sampleCount: nextWeights.sampleCount,
          updatedAt: ts,
        })
        .where(eq(adaptationProfiles.id, existing[0].id));
    } else {
      await db.insert(adaptationProfiles).values({
        id: newId("prof"),
        sessionId: params.sessionId,
        taskCategory: cat,
        simplicityPref: nextWeights.simplicityPref,
        voicePref: nextWeights.voicePref,
        safetyStrictness: nextWeights.safetyStrictness,
        assertivenessPref: nextWeights.assertivenessPref,
        preferredLanguage: nextWeights.preferredLanguage,
        sampleCount: nextWeights.sampleCount,
        updatedAt: ts,
      });
    }
  }

  if (params.language) {
    await db
      .update(sessions)
      .set({ preferredLanguage: params.language, lastActiveAt: ts })
      .where(eq(sessions.id, params.sessionId));
  }

  const fbId = newId("fb");
  await db.insert(feedbackEvents).values({
    id: fbId,
    sessionId: params.sessionId,
    taskId: params.taskId ?? null,
    signalType: params.signalType,
    signalValue,
    beforeSnapshotJson: JSON.stringify(current),
    afterSnapshotJson: JSON.stringify(nextWeights),
    reason,
    createdAt: ts,
  });

  return {
    feedbackId: fbId,
    before: current,
    after: nextWeights,
    uiPolicy: computeUiPolicy(nextWeights),
    reason,
  };
}

export async function getWorkspaceData(sessionId: string) {
  await ensureSchema();
  const db = getDb();

  const [sessionRows, taskRows, linkRows, memoryRows, allSteps, weights, recentFeedback] = await Promise.all([
    db.select().from(sessions).where(eq(sessions.id, sessionId)).limit(1),
    db.select().from(tasks).where(eq(tasks.sessionId, sessionId)).orderBy(desc(tasks.priorityScore), desc(tasks.updatedAt)),
    db.select().from(taskLinks).where(eq(taskLinks.sessionId, sessionId)),
    db.select().from(memoryCards).where(eq(memoryCards.sessionId, sessionId)),
    db.select({ taskId: taskSteps.taskId, isCompleted: taskSteps.isCompleted }).from(taskSteps),
    getPolicyWeights(sessionId, "global"),
    db
      .select()
      .from(feedbackEvents)
      .where(eq(feedbackEvents.sessionId, sessionId))
      .orderBy(desc(feedbackEvents.createdAt))
      .limit(5),
  ]);

  const taskIdSet = new Set(taskRows.map((t) => t.id));
  const stepCounts: Record<string, { total: number; done: number }> = {};
  for (const s of allSteps) {
    if (!taskIdSet.has(s.taskId)) continue;
    const entry = stepCounts[s.taskId] ?? { total: 0, done: 0 };
    entry.total += 1;
    if (s.isCompleted === 1) entry.done += 1;
    stepCounts[s.taskId] = entry;
  }

  const maxStakes = taskRows.reduce((m, t) => Math.max(m, t.stakesScore), 0.4);
  const uiPolicy = computeUiPolicy(weights, maxStakes);

  // Cross-session / history vendor pattern detection (pure SQL data, zero hallucination)
  const vendorBuckets = new Map<string, { count: number; totalAmount: number; displayName: string }>();
  for (const t of taskRows) {
    if (!t.vendorName) continue;
    const key = t.vendorName.toLowerCase().split(/[\s/]+/)[0]?.trim() ?? "";
    if (key.length < 3) continue;
    const entry = vendorBuckets.get(key) ?? { count: 0, totalAmount: 0, displayName: t.vendorName };
    entry.count += 1;
    entry.totalAmount += t.amountInr ?? 0;
    vendorBuckets.set(key, entry);
  }
  const vendorPatterns: Record<string, { count: number; totalAmount: number; label: string }> = {};
  for (const t of taskRows) {
    if (!t.vendorName) continue;
    const key = t.vendorName.toLowerCase().split(/[\s/]+/)[0]?.trim() ?? "";
    const bucket = vendorBuckets.get(key);
    if (bucket && bucket.count >= 2) {
      vendorPatterns[t.id] = {
        count: bucket.count,
        totalAmount: bucket.totalAmount,
        label: `Memory match: ${bucket.count} tasks involving ${bucket.displayName.split(/[\s/]+/)[0]}${
          bucket.totalAmount > 0 ? ` (₹${Math.round(bucket.totalAmount).toLocaleString("en-IN")} total)` : ""
        }`,
      };
    }
  }

  return {
    session: sessionRows[0] ?? null,
    weights,
    uiPolicy,
    tasks: taskRows,
    links: linkRows,
    memoryCards: memoryRows,
    stepCounts,
    vendorPatterns,
    recentFeedback,
  };
}

export async function getTaskDetail(sessionId: string, taskId: string) {
  await ensureSchema();
  const db = getDb();

  const taskRows = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.sessionId, sessionId)))
    .limit(1);
  const task = taskRows[0];
  if (!task) return null;

  const [stepRows, docRows, draftRows, memRows, callRows, allLinks, sessionTasks, weights, taskFeedback] =
    await Promise.all([
      db.select().from(taskSteps).where(eq(taskSteps.taskId, taskId)).orderBy(asc(taskSteps.stepOrder)),
      db.select().from(documents).where(eq(documents.taskId, taskId)).orderBy(desc(documents.createdAt)),
      db.select().from(drafts).where(eq(drafts.taskId, taskId)).orderBy(desc(drafts.createdAt)),
      db.select().from(memoryCards).where(eq(memoryCards.taskId, taskId)).limit(1),
      db.select().from(callSessions).where(eq(callSessions.taskId, taskId)).orderBy(desc(callSessions.startedAt)),
      db.select().from(taskLinks).where(eq(taskLinks.sessionId, sessionId)),
      db.select({ id: tasks.id, title: tasks.title, category: tasks.category, status: tasks.status }).from(tasks).where(eq(tasks.sessionId, sessionId)),
      getPolicyWeights(sessionId, task.category as TaskCategory),
      db.select().from(feedbackEvents).where(eq(feedbackEvents.sessionId, sessionId)).orderBy(desc(feedbackEvents.createdAt)).limit(6),
    ]);

  const relatedLinks = allLinks
    .filter((l) => l.sourceTaskId === taskId || l.targetTaskId === taskId)
    .map((l) => {
      const otherId = l.sourceTaskId === taskId ? l.targetTaskId : l.sourceTaskId;
      const other = sessionTasks.find((t) => t.id === otherId);
      return {
        ...l,
        relatedTask: other ?? null,
        direction: l.sourceTaskId === taskId ? "outgoing" : "incoming",
      };
    });

  const vendorKey = task.vendorName?.toLowerCase().split(/[\s/]+/)[0]?.trim() ?? "";
  const matchingVendorTasks =
    vendorKey.length >= 3
      ? sessionTasks.filter((t) => t.id !== taskId && t.title.toLowerCase().includes(vendorKey))
      : [];
  const allDocRows = await db.select({ taskId: documents.taskId, redFlagsJson: documents.redFlagsJson }).from(documents);
  const sessionTaskIdSet = new Set(sessionTasks.map((t) => t.id));
  const priorRedFlagCount = allDocRows
    .filter((d) => sessionTaskIdSet.has(d.taskId))
    .reduce((sum, d) => {
      try {
        const arr = JSON.parse(d.redFlagsJson || "[]") as unknown[];
        return sum + arr.length;
      } catch {
        return sum;
      }
    }, 0);

  return {
    task,
    steps: stepRows,
    documents: docRows,
    drafts: draftRows,
    memoryCard: memRows[0] ?? null,
    calls: callRows,
    links: relatedLinks,
    vendorHistory:
      matchingVendorTasks.length > 0
        ? {
            count: matchingVendorTasks.length + 1,
            relatedTitles: matchingVendorTasks.map((t) => t.title),
            totalRedFlagsInSession: priorRedFlagCount,
          }
        : null,
    weights,
    uiPolicy: computeUiPolicy(weights, task.stakesScore),
    recentFeedback: taskFeedback,
  };
}

export async function getCallDetail(sessionId: string, callSessionId: string) {
  await ensureSchema();
  const db = getDb();
  const callRows = await db
    .select()
    .from(callSessions)
    .where(and(eq(callSessions.id, callSessionId), eq(callSessions.sessionId, sessionId)))
    .limit(1);
  const call = callRows[0];
  if (!call) return null;

  const [turns, events] = await Promise.all([
    db.select().from(callTurns).where(eq(callTurns.callSessionId, callSessionId)).orderBy(asc(callTurns.turnIndex)),
    db.select().from(firewallEvents).where(eq(firewallEvents.callSessionId, callSessionId)).orderBy(desc(firewallEvents.createdAt)),
  ]);

  return { call, turns, firewallEvents: events };
}

export async function getInsightsData(sessionId: string) {
  await ensureSchema();
  const db = getDb();

  const [profiles, feedbacks, audits] = await Promise.all([
    db.select().from(adaptationProfiles).where(eq(adaptationProfiles.sessionId, sessionId)),
    db.select().from(feedbackEvents).where(eq(feedbackEvents.sessionId, sessionId)).orderBy(desc(feedbackEvents.createdAt)).limit(30),
    db.select().from(firewallEvents).where(eq(firewallEvents.sessionId, sessionId)).orderBy(desc(firewallEvents.createdAt)).limit(30),
  ]);

  return { profiles, feedbackEvents: feedbacks, firewallEvents: audits };
}

export async function deleteSessionAllData(sessionId: string) {
  await ensureSchema();
  const db = getDb();
  await db.delete(sessions).where(eq(sessions.id, sessionId));
}
