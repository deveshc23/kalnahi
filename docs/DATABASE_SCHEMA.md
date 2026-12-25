# KalNahi — Database Schema & Data Model

> **Engine:** SQLite locally (`file:./data/kalnahi.db`) / Turso LibSQL in production via **Drizzle ORM**
> **Future Migration Path:** Clean Drizzle schema maps 1:1 to PostgreSQL (Supabase/RDS) if KalNahi scales into a multi-tenant startup.

---

## 1. Entity Relationship Diagram (ERD)

```mermaid
erDiagram
    SESSIONS ||--o{ TASKS : owns
    SESSIONS ||--o{ ADAPTATION_PROFILES : tunes
    SESSIONS ||--o{ FEEDBACK_EVENTS : emits
    TASKS ||--o{ TASK_LINKS : source_of
    TASKS ||--o{ TASK_LINKS : target_of
    TASKS ||--o{ TASK_STEPS : contains
    TASKS ||--o{ DOCUMENTS : extracts_from
    TASKS ||--o{ DRAFTS : generates
    TASKS ||--o{ CALL_SESSIONS : runs
    CALL_SESSIONS ||--o{ CALL_TURNS : records
    CALL_SESSIONS ||--o{ FIREWALL_EVENTS : guards
    TASKS ||--o{ MEMORY_CARDS : summarizes

    SESSIONS {
        text id PK
        text user_id nullable
        text preferred_language
        integer is_demo
        text created_at
        text last_active_at
    }

    TASKS {
        text id PK
        text session_id FK
        text title
        text category
        text status
        integer priority_score
        real stakes_score
        text original_input_text
        text input_language
        text due_date nullable
        text vendor_name nullable
        text reference_id nullable
        real amount_inr nullable
        integer snooze_count
        text created_at
        text updated_at
    }

    TASK_LINKS {
        text id PK
        text session_id FK
        text source_task_id FK
        text target_task_id FK
        text relation_type
        text shared_entity_json
    }

    TASK_STEPS {
        text id PK
        text task_id FK
        integer step_order
        text title
        text description_plain
        text step_type
        integer is_completed
        text completed_at nullable
    }

    DOCUMENTS {
        text id PK
        text task_id FK
        text session_id FK
        text doc_type
        text file_name_sanitized
        text mime_type
        integer byte_size
        text extracted_json
        text plain_summary
        text summary_language
        real ocr_confidence
        text red_flags_json
        text created_at
    }

    DRAFTS {
        text id PK
        text task_id FK
        text channel
        text language
        text tone
        text subject nullable
        text body
        text original_body
        integer was_user_edited
        text created_at
    }

    CALL_SESSIONS {
        text id PK
        text task_id FK
        text session_id FK
        text mode
        text language
        text status
        text outcome_summary nullable
        text started_at
        text ended_at nullable
    }

    CALL_TURNS {
        text id PK
        text call_session_id FK
        integer turn_index
        text speaker
        text original_text
        text language
        text audio_duration_ms nullable
        text firewall_status
        text prism_scores_json
        text created_at
    }

    FIREWALL_EVENTS {
        text id PK
        text call_session_id FK
        text call_turn_id FK
        text session_id FK
        text risk_category
        real probability
        real threshold_used
        text action_taken
        text user_decision nullable
        text created_at
    }

    MEMORY_CARDS {
        text id PK
        text task_id FK
        text session_id FK
        text last_summary
        text next_action
        text key_facts_json
        text spoken_script
        text spoken_language
        text updated_at
    }

    ADAPTATION_PROFILES {
        text id PK
        text session_id FK
        text task_category
        real simplicity_pref
        real voice_pref
        real safety_strictness
        real assertiveness_pref
        text preferred_language
        integer sample_count
        text updated_at
    }

    FEEDBACK_EVENTS {
        text id PK
        text session_id FK
        text task_id nullable
        text signal_type
        real signal_value
        text before_snapshot_json
        text after_snapshot_json
        text reason
        text created_at
    }
```

---

## 2. Key Constraints & Enum Values

- **`TASKS.category`**: `refund_dispute | notice_decoder | booking_followup | health_admin | general`
- **`TASKS.status`**: `intake | ready | in_progress | awaiting_external | blocked_safety | done`
- **`TASK_LINKS.relation_type`**: `depends_on | shares_entity | same_vendor | follow_up_for`
- **`TASK_STEPS.step_type`**: `review_doc | send_draft | make_call | confirm_outcome | reminder`
- **`DRAFTS.channel`**: `email | whatsapp | formal_letter`
- **`CALL_SESSIONS.mode`**: `ai_rep_sim | human_mic | pstn_future`
- **`CALL_TURNS.speaker`**: `agent | rep | system`
- **`CALL_TURNS.firewall_status`**: `SAFE | CONFIRM | BLOCKED`
- **`FIREWALL_EVENTS.risk_category`**: `sensitive_data_request | financial_commitment | retention_stall | coercion_or_urgency | policy_mismatch | goal_alignment`
- **`FIREWALL_EVENTS.action_taken`**: `ALLOW | ASK_USER | HARD_BLOCK`
- **`FIREWALL_EVENTS.user_decision`**: `null | BLOCK_AND_DEFLECT | APPROVE_ONCE | TAKE_OVER`
- **`FEEDBACK_EVENTS.signal_type`**: `thumbs_up | thumbs_down | simpler_requested | repeat_audio | draft_edited | language_switched | safety_override | safety_confirmed | reminder_snoozed | call_resolved`

Unique & check constraints:
- `UNIQUE (session_id, task_category)` on `ADAPTATION_PROFILES`
- `UNIQUE (task_id, step_order)` on `TASK_STEPS`
- `UNIQUE (call_session_id, turn_index)` on `CALL_TURNS`
- All `*_pref` / `*_score` / `probability` columns clamped `[0.0, 1.0]` at domain layer + SQL `CHECK` constraints.
- Foreign keys enabled (`PRAGMA foreign_keys = ON`) with `ON DELETE CASCADE` from `SESSIONS` down so 1-click privacy purge deletes *every* child row atomically.

---

## 3. Indexing Strategy

- `idx_tasks_session_status` on `TASKS(session_id, status, updated_at DESC)` — fast workspace load
- `idx_task_links_session` on `TASK_LINKS(session_id, source_task_id)` — fast intersecting graph rendering
- `idx_call_turns_session_order` on `CALL_TURNS(call_session_id, turn_index ASC)` — ordered transcript replay
- `idx_firewall_events_session` on `FIREWALL_EVENTS(session_id, created_at DESC)` — audit log page
- `idx_feedback_events_session` on `FEEDBACK_EVENTS(session_id, created_at DESC)` — adaptation trace

---

## 4. Migration, Retention & Privacy Policy

- **Migrations:** Generated & applied via `drizzle-kit` (`npm run db:generate` / `npm run db:migrate`). Seed script (`src/db/seed.ts`) is **idempotent** and provisions the 3 realistic sample scenarios per fresh guest session.
- **Zero Raw Sensitive Files:** `DOCUMENTS` stores only sanitized metadata, structured extracted JSON, and redacted summaries — never raw PDFs, images, or voice audio blobs.
- **1-Click Session Purge:** `DELETE /api/session` cascades deletion across all 12 tables and clears the signed session cookie.
- **Inactive Guest Retention (P2):** Scheduled cleanup purges anonymous `is_demo = 0` sessions inactive > 30 days.
