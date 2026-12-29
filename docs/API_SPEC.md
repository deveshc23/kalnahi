# KalNahi — API Specification

> **Base Path:** `/api` (Next.js App Router Route Handlers)
> **Auth:** HttpOnly HMAC-signed `kalnahi_session` cookie (auto-created on first request via `GuestAuthAdapter`; never trusts client-supplied `session_id`)
> **Error Envelope:** Every non-2xx response returns `{ "error": { "code": string, "message": string, "retryable": boolean } }`
> **Validation:** Every request body & query param validated strictly with `zod`.

> **Answers While They Are Made:** `POST /api/intake`, `POST /api/calls/[id]/turn` and `POST /api/tasks/[id]/drafts` answer with server-sent events if the request has `Accept: text/event-stream` (ADR-026). Each is one `data:` line of JSON with a `type`. `write` (`{ key, from, text }`) replaces the text `key` from the letter `from` on. `stage` says what is being done. `done` comes last and holds what the ordinary answer would. `problem` (`{ status, error }`) takes its place if something goes wrong on the way. What goes wrong before the first event is an ordinary error.

---

## 1. Session & Workspace

### `GET /api/workspace`
Bootstraps anonymous session if absent (optionally seeds 3 realistic demo scenarios on first visit), returns active tasks, intersecting links, memory cards, current `uiPolicy`, and active runtime mode (`{ mockMode: boolean }`). `mockMode` is also `true` while a live site can't use its Sarvam credits. `paused` is the sentence that tells people why no new note can be read right now, or `null` (ADR-020).
- **Response `200`:**
  ```json
  {
    "mockMode": true,
    "paused": null,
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
3. `LlmAdapter.decomposeTasks()` (`Sarvam 105B`) splits **1..N intersecting tasks** + links + steps + draft. Before that, `Prism` says whether somebody has to be written to, and whether the note is only about the document (ADR-023). If a task needs a draft and has none, `Prism` says whether the person already contacted the company, and 105B writes the draft on its own
4. `DecisionAdapter.scoreTaskStakes()` (`Sarvam Prism`) scores urgency, risk & stakes
5. `Mayura` (`TranslateAdapter`) produces plain-language summary in adapted language
6. Updates `memory_cards` + logs implicit `language_switched` / `voice_intake` adaptation signal

As events: `stage` (`listen`, `read`, `plan` or `weigh`, each with `done: false` and then `true`; some overlap), `write` with the keys `heard`, `fact.<label>`, `paper`, `<n>.title`, `<n>.step.<m>`, `<n>.detail.<m>`, `<n>.next` and `<n>.message`, and `done` with `{ result, workspace }`, where `workspace` is what `GET /api/workspace` would answer.

Every Sarvam step finishes before the first row is written, and all rows go in one batch, so a note is saved whole or not at all. If 105B's answer can't be used twice in a row, the response is `502` with a message for the person. A file without readable text gives `422`.
- **Response `201`:** `{ tasks, links, document?, adaptationUpdate? }`

---

## 3. Tasks, Steps & Drafts

### `GET /api/tasks/[id]`
Returns full task detail: extracted document data, linked sibling tasks, ordered steps, drafts, memory card, call sessions summary, and computed `taskUiPolicy` + adaptation trace. `companySearch` is what a search has already found out about the company, as in `POST /api/tasks/[id]/contacts`, or `null`.

### `PATCH /api/tasks/[id]`
Updates `status`, `dueDate`, or triggers `snooze` (moves the due date one day later, or to tomorrow if the task is late or has no date, increments `snooze_count` and emits an implicit `reminder_snoozed` signal to the Adaptive Policy Engine!).

### `PATCH /api/tasks/[id]/steps/[stepId]`
Marks step complete/incomplete and refreshes the task's `memory_cards` summary automatically.

### `POST /api/tasks/[id]/drafts`
Generates (or regenerates in a simpler/firmer tone or different language: `en | hi | hinglish | mr | ta`) an `email | whatsapp | formal_letter` draft. A new version starts from the latest one, with the edits the person saved, so its facts stay the same. Only a task without a message gets one written from the note. (With `MOCK_MODE=true`, every version comes from a template.)

### `PATCH /api/drafts/[id]`
Saves user edits to a draft. Compares length/tone diff against `original_body` and emits `draft_edited` signal so future drafts adapt automatically!

### `POST /api/tasks/[id]/contacts`
Starts looking for the company's own page, for a company that isn't on KalNahi's list. An agent at Sarvam (Cowork, Managed Agents API) gets the company's name and whether it's about a complaint or a booking, and nothing else. If somebody has asked about the same company before, the answer is there at once (ADR-022).
- **Response `200`:** `{ search }`, which is `{ status: "searching" }`, `{ status: "found", pages: string[], checkedOn: string }` with one or two links, or `{ status: "nothing", checkedOn: string }`. An address or a phone number never comes from a search.
- **Errors:** `400` if there is nothing to look up, `402` without credits, `409` in the simulation, `429` when today's searches are used up.

### `GET /api/tasks/[id]/contacts`
How far that search is, in the same form. The browser asks every three seconds. `search` is `null` if it came to nothing and can be started again.

### `GET /api/tasks/[id]/reminder`
The day by which the company should have answered, as a calendar file. It has the official place to go to if they didn't.
- **Response `200`:** `text/calendar`, one event for the whole day, with an alarm at nine in the morning.
- **Response `404`:** neither the message nor the call is ticked off yet, or KalNahi can't say where to go next.

### `POST /api/tasks/[id]/speak`
Prepares a spoken recap: the given `text`, or else the task's `memory_card.spoken_script`, in the adapted language and pace. It answers at once, and the voice comes from `GET /api/voice/[id]`.
- **Response `200`, a spoken line:** `{ url: string | null, fallbackText: string, language: string, pace: number }`. `url` is where the voice streams from, and the same words at the same pace always have the same one. It is `null` in the simulation, where the browser's own voice reads `fallbackText`.

### `POST /api/tasks/[id]/voice-note`
Turns a message into words that can be said aloud, and checks them. Nothing is recorded yet (ADR-025). Body: `{ message, language, speaks, speaker }`. `message` is what the box says now, `language` is that of the note, `speaks` that of the person, and `speaker` is `"woman"`, `"man"` or `null`, for languages whose verbs show it.
- **Response `200`:** `{ id, words, meaning, leftOut }`. `meaning` is the same in the person's language, or `null` if they speak the language of the note. `leftOut` are the codes and links that stay in the written message. `id` is `null` in the simulation, where no voice can be copied.
- **Response `422`:** there is nothing to say, or a copied voice may not say it.

### `POST /api/voice-notes/[id]`
Says that note in the person's own voice. Form fields: `recording`, in which the person reads the permission (WAV, 16 bits, 24,000 a second, one channel, 28 seconds at most), and `language`, the one that they read it in.
- **Response `200`:** `audio/mpeg`. KalNahi doesn't store it.
- **Response `404`:** the note isn't from this session, or it was erased.
- **Response `422`:** the lines weren't heard from the beginning on, or the copied voice said something else twice. The page then asks for a new recording. After `429` and `502` it keeps the old one.

### `GET /api/voice/[id]`
The voice for one line that KalNahi has already shown, streamed from `Bulbul` while it is still speaking (`SpeechAdapter.stream()`). Only for the session that the line belongs to.
- **Response `200`:** `audio/mpeg`. The browser may keep it for a day, because the same line always sounds the same.
- **Response `204`:** there is no recording, because today's share or the credits are used up. The browser's own voice reads the line.

### `POST /api/tasks/[id]/companion`
"Do it with me" (ADR-024): opens a live line to Sarvam's voice agent for the step that is next. Body: `{ stepId, live }`. `live` says whether the browser may use the microphone. Without one no line is opened, because every started minute is paid.
- **Response `200`:** `{ line, note, greeting, replies }`. `line` is `{ address, hello }`: a signed WebSocket address for one conversation, and the first message to send there. It is `null` when the buttons have to answer, and `note` says why. `greeting` and the three `replies` (`opened`, `done`, `later`) are spoken lines as in `POST /api/tasks/[id]/speak`. On a live line `replies` is `null`, because the agent answers.
- **Response `400`:** this isn't the next step, or not one that KalNahi can keep somebody company with.

### `POST /api/tasks/[id]/companion/heard`
What an answer on the line means for the step. Body: `{ stepId, said, asked }`, where `asked` is what KalNahi said before it. `Prism` scores it. Numbers with four digits or more are hidden first, and nothing is saved.
- **Response `200`:** `{ meaning: "done" | "later" | "go_on" }`, and `go_on` if Prism isn't sure or doesn't answer. This changes nothing by itself. The page then does what the button for that answer does.

---

## 4. Live Voice Call Studio & `Sarvam Prism` Firewall

### `POST /api/calls`
Starts a new `call_sessions` record for a task (`mode: "ai_rep_sim" | "human_mic"`, `language`). Returns KalNahi's greeting (`openingTurn`), its `voice` (a spoken line as above), and `mockMode`, which says whether this call follows a script.

### `POST /api/calls/[id]/turn`
Accepts `multipart/form-data` (audio blob) OR `application/json` (`{ repText?, autoSimulateRep?: boolean }`).
- **If `autoSimulateRep: true`:** AI Support Rep Simulator (`Sarvam 105B`) generates the next realistic Indian rep line (includes polite opening → hold/retention stall → subtle OTP/card verification trap!).
- **As events:** `write` with the key `rep` while the line comes, `stage` `checking` once all of it is there, and after a safe line `verdict` (`{ repTurn, firewall }`) and `stage` `thinking`. `done` holds KalNahi's reply, which is never sent before its own check is through.
- **Every rep utterance runs through `DecisionAdapter.evaluateTurn()` (`Sarvam Prism`)** returning calibrated probabilities `[0..1]`:
  - `sensitive_data_request`
  - `financial_commitment`
  - `retention_stall`
  - `coercion_or_urgency`
  - `goal_alignment`
  - `goes_ahead_without_secret`, `asks_for_something`, `asks_for_action` and `has_to_do_something`, which tell "I'll do it without the OTP" from "without the OTP there's no refund" and "no OTP needed, just approve my request" (ADR-017)
  - `wants_phone_action` and `only_information`, read together as `deviceControl`: they want an app, the screen, an approval, a scan or a link (ADR-019)
- **Firewall Gate Logic (threshold pulled dynamically from Adaptive Policy Engine!):**
  - If the line names an app for remote control or asks to share the screen → **HARD_BLOCK** as `device_control`, whatever the scores say.
  - Else if `sensitive_data_request >= hardBlockThreshold` OR `coercion_or_urgency >= hardBlockThreshold` → **HARD_BLOCK** (no outbound reply sent; logs `firewall_events`; returns user resolution choices).
  - Else if any risk >= `confirmThreshold` → **ASK_USER** (holds drafted reply for 1-tap approval).
  - Else → **ALLOW** (post-checks agent draft for accidental PII leak → saves turn & updates `memory_cards` → answers with the words, and the voice follows).
- **Response `200`:** `{ status: "SENT" | "CONFIRM" | "BLOCKED", repTurn, agentTurn?, voice?, firewall: { scores, action, thresholdUsed, reason }, mockMode }`. `voice` is a spoken line as in `POST /api/tasks/[id]/speak`. `mockMode` turns `true` in the middle of a call when the script takes over (ADR-020).

### `POST /api/calls/[id]/firewall/[eventId]/resolve`
Body: `{ decision: "BLOCK_AND_DEFLECT" | "APPROVE_ONCE" | "TAKE_OVER" }`.
Logs user decision, emits `safety_confirmed` or `safety_override` adaptation signal, and if `BLOCK_AND_DEFLECT`, generates a polite firm Hinglish deflection (*"Main OTP ya card number share nahi kar sakta, kripya ticket ID bhej dijiye"*). Returns `agentTurn` and its `voice`.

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
Returns `{ ok: true, mockMode, companion, dbReady, version }`, with `mockMode` as in `GET /api/workspace` (never exposes secret keys or connection strings). `companion` says whether "Do it with me" is there: with a live voice, or with the script.

---

## 7. Rate Limits & Error Codes

- Rate limit (per signed session): max `20` live intake/call turns per minute in `MOCK_MODE=false` (`120/min` in mock mode) to protect Sarvam credits.
- Daily share for the whole site in live mode, counted in the database until midnight in India: `60` notes, `60` rewrites and second opinions, `300` lines of a call, `300` voices, where a text counts once for every 250 characters, `30` searches for a company's page, `40` voice notes in people's own voices, and `12` live lines for "Do it with me" (`DAILY_LIMIT_NOTES`, `_MESSAGES`, `_CALLS`, `_VOICES`, `_SEARCHES`, `_VOICE_NOTES`, `_COMPANIONS`; `0` means none at all). Notes, rewrites, searches and voice notes then answer `DAILY_LIMIT`. Calls go on with the script, "Do it with me" goes on with its buttons, and voices answer `204` (ADR-020).
- Standard error codes: `INVALID_INPUT (400)`, `UNSUPPORTED_FILE (415)`, `FILE_TOO_LARGE (413)`, `UNREADABLE_DOCUMENT (422)`, `UNAUTHORIZED_SESSION (401)`, `NOT_FOUND (404)`, `NOT_IN_DEMO (409)`, `RATE_LIMITED (429)`, `DAILY_LIMIT (429)`, `SARVAM_CREDITS_EXHAUSTED (402)`, `SARVAM_UPSTREAM_ERROR (502)`.
