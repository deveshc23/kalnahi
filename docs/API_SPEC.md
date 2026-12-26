# KalNahi — API Specification

> **Base Path:** `/api` (Next.js App Router Route Handlers)
> **Auth:** HttpOnly HMAC-signed `kalnahi_session` cookie (auto-created on first request via `GuestAuthAdapter`; never trusts client-supplied `session_id`)
> **Error Envelope:** Every non-2xx response returns `{ "error": { "code": string, "message": string, "retryable": boolean } }`
> **Validation:** Every request body & query param validated strictly with `zod`.

---

## 1. Session & Workspace

### `GET /api/workspace`
Bootstraps anonymous session if absent (optionally seeds 3 realistic demo scenarios on first visit), returns active tasks, intersecting links, memory cards, current `uiPolicy`, and active runtime mode (`{ mockMode: boolean }`).
- **Response `200`:**
  ```json
  {
    "mockMode": true,
    "session": { "id": "sess_...", "preferredLanguage": "hinglish" },
    "uiPolicy": {
      "density": "balanced",
      "fontScale": 1.0,
      "autoAudioRecap": false,
      "stepGranularity": "standard",
      "confirmThreshold": 0.55,
      "hardBlockThreshold": 0.75
    },
    "tasks": [],
    "links": [],
    "memoryCards": []
  }
  ```

### `POST /api/session/seed`
Idempotently loads the 3 realistic Indian demo scenarios (*Refund Dispute w/ OTP Trap*, *Confusing Hospital/Insurance Bill*, *Intersecting Dentist + Utility Follow-Up*) into the current session.

### `DELETE /api/session/seed`
Clears the sample tasks and everything that hangs on them: steps, messages, documents, links, calls and recaps. The person's own tasks stay, and the samples don't come back by themselves.
- **Response `200`:** `{ ok: true }`. Without a session, `401`.

### `DELETE /api/session`
Atomically purges all data owned by the current session (`ON DELETE CASCADE`) and clears the cookie (privacy purge).

---

## 2. Omni-Intake & Document Decoding

### `POST /api/intake`
Accepts `multipart/form-data` OR `application/json`:
- `text?: string` (max 4,000 chars)
- `file?: File` (optional PDF/PNG/JPG/WEBP, max 4 MB, MIME + magic-byte checked). The browser makes larger photos smaller before it sends them
- `audio?: File` (optional WebM/WAV/MP3, max 4 MB together with the file)
- `languageHint?: "en" | "hi" | "hinglish" | "mr" | "ta"`

**Server Pipeline:**
1. If `audio` → `SpeechAdapter.transcribe()` (`Saaras`)
2. If `file` → `DocumentAdapter.parseAndExtract()` (`Document AI`)
3. `LlmAdapter.decomposeTasks()` (`Sarvam 105B`) splits **1..N intersecting tasks** + links + steps + draft
4. `DecisionAdapter.scoreTaskStakes()` (`Sarvam Prism`) scores urgency, risk & stakes
5. `Mayura` (`TranslateAdapter`) produces plain-language summary in adapted language
6. Updates `memory_cards` + logs implicit `language_switched` / `voice_intake` adaptation signal

Every Sarvam step finishes before the first row is written, so a note is saved whole or not at all. If 105B's answer can't be used twice in a row, the response is `502` with a message for the person. A file without readable text gives `422`.
- **Response `201`:** `{ tasks, links, document?, adaptationUpdate? }`

---

## 3. Tasks, Steps & Drafts

### `GET /api/tasks/[id]`
Returns full task detail: extracted document data, linked sibling tasks, ordered steps, drafts, memory card, call sessions summary, and computed `taskUiPolicy` + adaptation trace.

### `PATCH /api/tasks/[id]`
Updates `status`, `dueDate`, or triggers `snooze` (automatically increments `snooze_count` and emits an implicit `reminder_snoozed` signal to the Adaptive Policy Engine!).

### `PATCH /api/tasks/[id]/steps/[stepId]`
Marks step complete/incomplete and refreshes the task's `memory_cards` summary automatically.

### `POST /api/tasks/[id]/drafts`
Generates (or regenerates in a simpler/firmer tone or different language: `en | hi | hinglish | mr | ta`) an `email | whatsapp | formal_letter` draft. A new version starts from the latest one, with the edits the person saved, so its facts stay the same. Only a task without a message gets one written from the note. (With `MOCK_MODE=true`, every version comes from a template.)

### `PATCH /api/drafts/[id]`
Saves user edits to a draft. Compares length/tone diff against `original_body` and emits `draft_edited` signal so future drafts adapt automatically!

### `POST /api/tasks/[id]/speak`
Generates spoken recap audio via `SpeechAdapter.synthesize()` (`Bulbul`) for the task's `memory_card.spoken_script` or document plain summary in the adapted language and pace.
- **Response `200`:** `{ audioBase64?: string, mimeType: string, fallbackText: string, durationMs: number, mockFallback: boolean }`

---

## 4. Live Voice Call Studio & `Sarvam Prism` Firewall

### `POST /api/calls`
Starts a new `call_sessions` record for a task (`mode: "ai_rep_sim" | "human_mic"`, `language`). Returns initial greeting turn from KalNahi + initial `Prism` readiness scores.

### `POST /api/calls/[id]/turn`
Accepts `multipart/form-data` (audio blob) OR `application/json` (`{ repText?, autoSimulateRep?: boolean }`).
- **If `autoSimulateRep: true`:** AI Support Rep Simulator (`Sarvam 105B`) generates the next realistic Indian rep line (includes polite opening → hold/retention stall → subtle OTP/card verification trap!).
- **Every rep utterance runs through `DecisionAdapter.evaluateTurn()` (`Sarvam Prism`)** returning calibrated probabilities `[0..1]`:
  - `sensitive_data_request`
  - `financial_commitment`
  - `retention_stall`
  - `coercion_or_urgency`
  - `goal_alignment`
- **Firewall Gate Logic (threshold pulled dynamically from Adaptive Policy Engine!):**
  - If `sensitive_data_request >= hardBlockThreshold` OR `coercion_or_urgency >= hardBlockThreshold` → **HARD_BLOCK** (no outbound reply sent; logs `firewall_events`; returns user resolution choices).
  - Else if any risk >= `confirmThreshold` → **ASK_USER** (holds drafted reply for 1-tap approval).
  - Else → **ALLOW** (post-checks agent draft for accidental PII leak → synthesizes `Bulbul` audio → saves turn & updates `memory_cards`).
- **Response `200`:** `{ status: "SENT" | "CONFIRM" | "BLOCKED", repTurn, agentTurn?, audio?, firewall: { scores, action, thresholdUsed, reason } }`

### `POST /api/calls/[id]/firewall/[eventId]/resolve`
Body: `{ decision: "BLOCK_AND_DEFLECT" | "APPROVE_ONCE" | "TAKE_OVER" }`.
Logs user decision, emits `safety_confirmed` or `safety_override` adaptation signal, and if `BLOCK_AND_DEFLECT`, generates a polite firm Hinglish deflection (*"Main OTP ya card number share nahi kar sakta, kripya ticket ID bhej dijiye"*).

### `POST /api/calls/[id]/end`
Marks the call ended, summarizes it via `Sarvam 105B`, updates `memory_cards`, emits `call_resolved` signal. Every call is practice: `outcomeSummary` starts with a line that says so, in the language of the call, and no step is ticked. If the other side never spoke, that line is all there is, and the task keeps its recap.
- **Response `200`:** `{ ok, outcomeSummary, nextAction }`. `nextAction` is the task's next open step.

---

## 5. Adaptive Policy & Insights

### `POST /api/feedback`
Body: `{ taskId?, signalType, contextNote? }`.
Valid `signalType`: `thumbs_up | thumbs_down | simpler_requested | repeat_audio | language_switched`.
Updates `adaptation_profiles` weights atomically, inserts `feedback_events` with `before_snapshot` & `after_snapshot`, and returns the updated `uiPolicy` + human-readable explanation immediately.

### `GET /api/insights`
Returns current `adaptation_profiles` across categories, recent `feedback_events` (with deltas), and recent `firewall_events` audit log.

---

## 6. Health Check

### `GET /api/health`
Returns `{ ok: true, mockMode, dbReady, version }` (never exposes secret keys or connection strings).

---

## 7. Rate Limits & Error Codes

- Rate limit (per signed session): max `20` live intake/call turns per minute in `MOCK_MODE=false` (`120/min` in mock mode) to protect Sarvam credits.
- Standard error codes: `INVALID_INPUT (400)`, `UNSUPPORTED_FILE (415)`, `FILE_TOO_LARGE (413)`, `UNREADABLE_DOCUMENT (422)`, `UNAUTHORIZED_SESSION (401)`, `NOT_FOUND (404)`, `RATE_LIMITED (429)`, `SARVAM_CREDITS_EXHAUSTED (402)`, `SARVAM_UPSTREAM_ERROR (502)`.
