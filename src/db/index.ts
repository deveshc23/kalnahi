import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import fs from "fs";
import path from "path";
import * as schema from "./schema";
import { getEnv } from "@/lib/env";

let clientInstance: Client | null = null;
let dbInstance: LibSQLDatabase<typeof schema> | null = null;
let schemaReadyPromise: Promise<void> | null = null;

function ensureLocalDir(url: string) {
  if (!url.startsWith("file:")) return;
  const relPath = url.replace(/^file:/, "");
  const dir = path.dirname(path.resolve(process.cwd(), relPath));
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function getDbClient(): Client {
  if (clientInstance) return clientInstance;
  const env = getEnv();
  ensureLocalDir(env.DATABASE_URL);
  clientInstance = createClient({
    url: env.DATABASE_URL,
    authToken: env.DATABASE_AUTH_TOKEN || undefined,
  });
  return clientInstance;
}

export function getDb(): LibSQLDatabase<typeof schema> {
  if (dbInstance) return dbInstance;
  dbInstance = drizzle(getDbClient(), { schema });
  return dbInstance;
}

const BOOTSTRAP_STATEMENTS = [
  `PRAGMA foreign_keys = ON;`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT,
    preferred_language TEXT NOT NULL DEFAULT 'hinglish',
    is_demo INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    last_active_at TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY NOT NULL,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'general',
    status TEXT NOT NULL DEFAULT 'ready',
    priority_score INTEGER NOT NULL DEFAULT 50,
    stakes_score REAL NOT NULL DEFAULT 0.4,
    original_input_text TEXT NOT NULL,
    input_language TEXT NOT NULL DEFAULT 'hinglish',
    due_date TEXT,
    vendor_name TEXT,
    reference_id TEXT,
    amount_inr REAL,
    snooze_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );`,
  `CREATE INDEX IF NOT EXISTS idx_tasks_session_status ON tasks(session_id, status, updated_at);`,
  `CREATE TABLE IF NOT EXISTS task_links (
    id TEXT PRIMARY KEY NOT NULL,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    source_task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    target_task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    relation_type TEXT NOT NULL,
    shared_entity_json TEXT NOT NULL DEFAULT '{}'
  );`,
  `CREATE INDEX IF NOT EXISTS idx_task_links_session ON task_links(session_id, source_task_id);`,
  `CREATE TABLE IF NOT EXISTS task_steps (
    id TEXT PRIMARY KEY NOT NULL,
    task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    step_order INTEGER NOT NULL,
    title TEXT NOT NULL,
    description_plain TEXT NOT NULL,
    step_type TEXT NOT NULL DEFAULT 'review_doc',
    is_completed INTEGER NOT NULL DEFAULT 0,
    completed_at TEXT
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_task_steps_order ON task_steps(task_id, step_order);`,
  `CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY NOT NULL,
    task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    doc_type TEXT NOT NULL DEFAULT 'bill',
    file_name_sanitized TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    byte_size INTEGER NOT NULL,
    extracted_json TEXT NOT NULL DEFAULT '{}',
    plain_summary TEXT NOT NULL,
    summary_language TEXT NOT NULL DEFAULT 'hinglish',
    ocr_confidence REAL NOT NULL DEFAULT 0.9,
    red_flags_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS drafts (
    id TEXT PRIMARY KEY NOT NULL,
    task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    channel TEXT NOT NULL DEFAULT 'email',
    language TEXT NOT NULL DEFAULT 'en',
    tone TEXT NOT NULL DEFAULT 'firm_polite',
    subject TEXT,
    body TEXT NOT NULL,
    original_body TEXT NOT NULL,
    was_user_edited INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS call_sessions (
    id TEXT PRIMARY KEY NOT NULL,
    task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    mode TEXT NOT NULL DEFAULT 'ai_rep_sim',
    language TEXT NOT NULL DEFAULT 'hinglish',
    status TEXT NOT NULL DEFAULT 'active',
    outcome_summary TEXT,
    started_at TEXT NOT NULL,
    ended_at TEXT
  );`,
  `CREATE TABLE IF NOT EXISTS call_turns (
    id TEXT PRIMARY KEY NOT NULL,
    call_session_id TEXT NOT NULL REFERENCES call_sessions(id) ON DELETE CASCADE,
    turn_index INTEGER NOT NULL,
    speaker TEXT NOT NULL,
    original_text TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'hinglish',
    audio_duration_ms INTEGER,
    firewall_status TEXT NOT NULL DEFAULT 'SAFE',
    prism_scores_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_call_turns_order ON call_turns(call_session_id, turn_index);`,
  `CREATE TABLE IF NOT EXISTS firewall_events (
    id TEXT PRIMARY KEY NOT NULL,
    call_session_id TEXT NOT NULL REFERENCES call_sessions(id) ON DELETE CASCADE,
    call_turn_id TEXT NOT NULL REFERENCES call_turns(id) ON DELETE CASCADE,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    risk_category TEXT NOT NULL,
    probability REAL NOT NULL,
    threshold_used REAL NOT NULL,
    action_taken TEXT NOT NULL,
    user_decision TEXT,
    created_at TEXT NOT NULL
  );`,
  `CREATE INDEX IF NOT EXISTS idx_firewall_events_session ON firewall_events(session_id, created_at);`,
  `CREATE TABLE IF NOT EXISTS memory_cards (
    id TEXT PRIMARY KEY NOT NULL,
    task_id TEXT NOT NULL UNIQUE REFERENCES tasks(id) ON DELETE CASCADE,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    last_summary TEXT NOT NULL,
    next_action TEXT NOT NULL,
    key_facts_json TEXT NOT NULL DEFAULT '[]',
    spoken_script TEXT NOT NULL,
    spoken_language TEXT NOT NULL DEFAULT 'hinglish',
    updated_at TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS adaptation_profiles (
    id TEXT PRIMARY KEY NOT NULL,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    task_category TEXT NOT NULL DEFAULT 'global',
    simplicity_pref REAL NOT NULL DEFAULT 0.42,
    voice_pref REAL NOT NULL DEFAULT 0.35,
    safety_strictness REAL NOT NULL DEFAULT 0.62,
    assertiveness_pref REAL NOT NULL DEFAULT 0.55,
    preferred_language TEXT NOT NULL DEFAULT 'hinglish',
    sample_count INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  );`,
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_adaptation_session_cat ON adaptation_profiles(session_id, task_category);`,
  `CREATE TABLE IF NOT EXISTS feedback_events (
    id TEXT PRIMARY KEY NOT NULL,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
    signal_type TEXT NOT NULL,
    signal_value REAL NOT NULL DEFAULT 1.0 CHECK (signal_value >= -1.0 AND signal_value <= 1.0),
    before_snapshot_json TEXT NOT NULL,
    after_snapshot_json TEXT NOT NULL,
    reason TEXT NOT NULL,
    created_at TEXT NOT NULL
  );`,
  `CREATE INDEX IF NOT EXISTS idx_feedback_events_session ON feedback_events(session_id, created_at);`,
];

export async function ensureSchema(): Promise<void> {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      const client = getDbClient();
      for (const stmt of BOOTSTRAP_STATEMENTS) {
        await client.execute(stmt);
      }
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  return schemaReadyPromise;
}
