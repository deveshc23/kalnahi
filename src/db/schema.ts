import { sql } from "drizzle-orm";
import { check, integer, real, sqliteTable, text, index, uniqueIndex } from "drizzle-orm/sqlite-core";

export const sessions = sqliteTable("sessions", {
  id: text("id").primaryKey(),
  userId: text("user_id"),
  preferredLanguage: text("preferred_language").notNull().default("hinglish"),
  isDemo: integer("is_demo").notNull().default(1),
  createdAt: text("created_at").notNull(),
  lastActiveAt: text("last_active_at").notNull(),
});

export const tasks = sqliteTable(
  "tasks",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    category: text("category").notNull().default("general"),
    status: text("status").notNull().default("ready"),
    priorityScore: integer("priority_score").notNull().default(50),
    stakesScore: real("stakes_score").notNull().default(0.4),
    originalInputText: text("original_input_text").notNull(),
    inputLanguage: text("input_language").notNull().default("hinglish"),
    dueDate: text("due_date"),
    vendorName: text("vendor_name"),
    referenceId: text("reference_id"),
    amountInr: real("amount_inr"),
    snoozeCount: integer("snooze_count").notNull().default(0),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [index("idx_tasks_session_status").on(t.sessionId, t.status, t.updatedAt)]
);

export const taskLinks = sqliteTable(
  "task_links",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    sourceTaskId: text("source_task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    targetTaskId: text("target_task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    relationType: text("relation_type").notNull(),
    sharedEntityJson: text("shared_entity_json").notNull().default("{}"),
  },
  (t) => [index("idx_task_links_session").on(t.sessionId, t.sourceTaskId)]
);

export const taskSteps = sqliteTable(
  "task_steps",
  {
    id: text("id").primaryKey(),
    taskId: text("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    stepOrder: integer("step_order").notNull(),
    title: text("title").notNull(),
    descriptionPlain: text("description_plain").notNull(),
    stepType: text("step_type").notNull().default("review_doc"),
    isCompleted: integer("is_completed").notNull().default(0),
    completedAt: text("completed_at"),
  },
  (t) => [uniqueIndex("uq_task_steps_order").on(t.taskId, t.stepOrder)]
);

export const documents = sqliteTable("documents", {
  id: text("id").primaryKey(),
  taskId: text("task_id")
    .notNull()
    .references(() => tasks.id, { onDelete: "cascade" }),
  sessionId: text("session_id")
    .notNull()
    .references(() => sessions.id, { onDelete: "cascade" }),
  docType: text("doc_type").notNull().default("bill"),
  fileNameSanitized: text("file_name_sanitized").notNull(),
  mimeType: text("mime_type").notNull(),
  byteSize: integer("byte_size").notNull(),
  extractedJson: text("extracted_json").notNull().default("{}"),
  plainSummary: text("plain_summary").notNull(),
  summaryLanguage: text("summary_language").notNull().default("hinglish"),
  ocrConfidence: real("ocr_confidence").notNull().default(0.9),
  redFlagsJson: text("red_flags_json").notNull().default("[]"),
  createdAt: text("created_at").notNull(),
});

export const drafts = sqliteTable("drafts", {
  id: text("id").primaryKey(),
  taskId: text("task_id")
    .notNull()
    .references(() => tasks.id, { onDelete: "cascade" }),
  channel: text("channel").notNull().default("email"),
  language: text("language").notNull().default("en"),
  tone: text("tone").notNull().default("firm_polite"),
  subject: text("subject"),
  body: text("body").notNull(),
  originalBody: text("original_body").notNull(),
  wasUserEdited: integer("was_user_edited").notNull().default(0),
  createdAt: text("created_at").notNull(),
});

export const callSessions = sqliteTable("call_sessions", {
  id: text("id").primaryKey(),
  taskId: text("task_id")
    .notNull()
    .references(() => tasks.id, { onDelete: "cascade" }),
  sessionId: text("session_id")
    .notNull()
    .references(() => sessions.id, { onDelete: "cascade" }),
  mode: text("mode").notNull().default("ai_rep_sim"),
  language: text("language").notNull().default("hinglish"),
  status: text("status").notNull().default("active"),
  outcomeSummary: text("outcome_summary"),
  startedAt: text("started_at").notNull(),
  endedAt: text("ended_at"),
});

export const callTurns = sqliteTable(
  "call_turns",
  {
    id: text("id").primaryKey(),
    callSessionId: text("call_session_id")
      .notNull()
      .references(() => callSessions.id, { onDelete: "cascade" }),
    turnIndex: integer("turn_index").notNull(),
    speaker: text("speaker").notNull(),
    originalText: text("original_text").notNull(),
    language: text("language").notNull().default("hinglish"),
    audioDurationMs: integer("audio_duration_ms"),
    firewallStatus: text("firewall_status").notNull().default("SAFE"),
    prismScoresJson: text("prism_scores_json").notNull().default("{}"),
    createdAt: text("created_at").notNull(),
  },
  (t) => [uniqueIndex("uq_call_turns_order").on(t.callSessionId, t.turnIndex)]
);

export const firewallEvents = sqliteTable(
  "firewall_events",
  {
    id: text("id").primaryKey(),
    callSessionId: text("call_session_id")
      .notNull()
      .references(() => callSessions.id, { onDelete: "cascade" }),
    callTurnId: text("call_turn_id")
      .notNull()
      .references(() => callTurns.id, { onDelete: "cascade" }),
    sessionId: text("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    riskCategory: text("risk_category").notNull(),
    probability: real("probability").notNull(),
    thresholdUsed: real("threshold_used").notNull(),
    actionTaken: text("action_taken").notNull(),
    userDecision: text("user_decision"),
    createdAt: text("created_at").notNull(),
  },
  (t) => [index("idx_firewall_events_session").on(t.sessionId, t.createdAt)]
);

export const memoryCards = sqliteTable("memory_cards", {
  id: text("id").primaryKey(),
  taskId: text("task_id")
    .notNull()
    .unique()
    .references(() => tasks.id, { onDelete: "cascade" }),
  sessionId: text("session_id")
    .notNull()
    .references(() => sessions.id, { onDelete: "cascade" }),
  lastSummary: text("last_summary").notNull(),
  nextAction: text("next_action").notNull(),
  keyFactsJson: text("key_facts_json").notNull().default("[]"),
  spokenScript: text("spoken_script").notNull(),
  spokenLanguage: text("spoken_language").notNull().default("hinglish"),
  updatedAt: text("updated_at").notNull(),
});

export const adaptationProfiles = sqliteTable(
  "adaptation_profiles",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    taskCategory: text("task_category").notNull().default("global"),
    simplicityPref: real("simplicity_pref").notNull().default(0.42),
    voicePref: real("voice_pref").notNull().default(0.35),
    safetyStrictness: real("safety_strictness").notNull().default(0.62),
    assertivenessPref: real("assertiveness_pref").notNull().default(0.55),
    preferredLanguage: text("preferred_language").notNull().default("hinglish"),
    sampleCount: integer("sample_count").notNull().default(0),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [uniqueIndex("uq_adaptation_session_cat").on(t.sessionId, t.taskCategory)]
);

export const feedbackEvents = sqliteTable(
  "feedback_events",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    taskId: text("task_id").references(() => tasks.id, { onDelete: "set null" }),
    signalType: text("signal_type").notNull(),
    signalValue: real("signal_value").notNull().default(1.0),
    beforeSnapshotJson: text("before_snapshot_json").notNull(),
    afterSnapshotJson: text("after_snapshot_json").notNull(),
    reason: text("reason").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (t) => [
    index("idx_feedback_events_session").on(t.sessionId, t.createdAt),
    check("chk_signal_value", sql`${t.signalValue} >= -1.0 AND ${t.signalValue} <= 1.0`),
  ]
);
