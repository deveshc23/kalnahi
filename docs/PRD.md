# KalNahi — Product Requirements Document (PRD)

> **Status:** Draft v1.0 | **Scope:** Hackathon MVP (Dec 25–30, 2026) + Post-MVP Roadmap
> **Priority Legend:** **P0** = Must-have to deliver core value | **P1** = High-impact polish | **P2** = Post-MVP / Startup roadmap

---

## 1. Product Overview & Problem Statement

Working adults (18–50) and older adults (60+) abandon everyday real-world tasks — refund disputes, confusing bills/notices, appointment reschedules, and vendor follow-ups — because reading messy documents, navigating multilingual phone calls, remembering multi-day follow-ups, and fearing privacy/OTP mistakes create unbearable friction.

**KalNahi** turns any messy voice rant, PDF, or screenshot into a **linked, executable task graph**, carries out formal drafts and **live multilingual browser voice calls** guarded by a **real-time calibrated `Sarvam Prism` Safety Firewall**, maintains persistent **memory cards**, and **self-adapts** its tone, language, pacing, UI clarity, and risk thresholds based on task stakes and user feedback — with no manual mode toggles.

---

## 2. User Personas

| Persona | Profile | Core Pain | How KalNahi Adapts (Automatically) |
| :--- | :--- | :--- | :--- |
| **Rohan (27, Working Professional)** | Product engineer in Bengaluru; speaks Hinglish; zero patience for hold music | Procrastinates on a ₹2,400 delayed Swiggy/airline refund + a confusing electricity bill surcharge | Concise action cards, crisp English dispute draft, fast-paced Hinglish call negotiation, compact deadline countdown |
| **Meera (38, Sandwich-Generation Parent)** | Manages work, home, and aging parents' hospital paperwork from another city | Gets forwarded blurry discharge summaries & mixed tasks in one voice note | Decomposes intersecting tasks into linked subtasks, extracts dates/fees cleanly, drafts polite escalation messages |
| **Dada ji / Shanti Ji (68, Retired Parent)** | Comfortable speaking Hindi/Marathi/Tamil; struggles with dense English forms & forgets prior steps | Loses track of clinic follow-ups, fears making mistakes or sharing sensitive info on calls | Automatically switches to larger readable steps, calm spoken `Bulbul` readbacks, repeatable *"Last Time We..."* memory recaps, and stricter `Prism` hard-blocks |

*(Note: Personas illustrate how one unified adaptive engine serves intersecting users — **there is no manual persona switcher**.)*

---

## 3. Flagship Core Use Cases (Confirmed V1 Scope)

1. **UC-1 — Refund & Billing Dispute Resolution**
   - Upload delayed order/overcharge screenshot or vent via voice → extract Order ID, vendor, amount, issue → generate formal dispute message → run live Hinglish call (AI Support Rep Simulator or live mic) with `Prism` catching retention stalls & **hard-blocking OTP/card requests** → save outcome & reference number.
2. **UC-2 — Confusing Document / Notice Action Decoder**
   - Upload bill, notice, insurance rejection, utility invoice, or prescription PDF/image → `Document AI` extracts key facts, deadlines, hidden fees, red flags → `Mayura` + `Sarvam 105B` explain in plain language (EN/HI/Hinglish/MR/TA) → generates step-by-step checklist + optional spoken `Bulbul` readback.
3. **UC-3 — Booking / Follow-Up Call & Intersecting Task Memory Loop**
   - Single voice dump containing one or intersecting tasks (e.g., *"Hospital bill check karna hai AND Friday ka dentist call reschedule karna hai"*) → splits into linked tasks sharing extracted context → runs follow-up voice call flow → maintains persistent **"Resume Where You Left Off"** memory cards until completed.

---

## 4. Feature Breakdown by Priority

### P0 — Absolutely Essential (MVP Core)
- **P0-1. Zero-Login Guest Workspace:** Instant anonymous session (`session_id` cookie/header) + 3 realistic preloaded Indian demo scenarios + blank intake. Clear privacy notice.
- **P0-2. Unified Messy Intake:** Text input, file upload (PDF/PNG/JPG/WEBP, validated & size-capped), and browser voice recording (`Saaras` STT across EN, HI, Hinglish, MR, TA).
- **P0-3. Intersecting Task Decomposition:** `Sarvam 105B` splits compound inputs into 1..N linked `Task` records with shared entities, deadlines, and ordered `TaskStep` actions.
- **P0-4. Document Decoder (`Document AI` + `Mayura`):** Extracts structured fields (issuer, amount, ID, due date, fees, action items, warning flags) + plain-language translation across 5 languages.
- **P0-5. Formal Action Draft Generator:** One-click copyable Email, WhatsApp message, or Formal Dispute Notice adapted to tone/language & task context.
- **P0-6. Live Browser Voice Call Engine:** Turn-based live audio call (`Saaras` → `Prism` → `Sarvam 105B` → `Bulbul`) supporting both **AI Support Rep Simulator** (includes realistic stall + OTP trap) and **Human Mic** ("Play the Rep"). Pluggable `CallChannelAdapter` interface.
- **P0-7. Real-Time `Sarvam Prism` Safety Firewall HUD:** Scores every call turn and risky draft with calibrated probabilities (`sensitive_data_request`, `financial_commitment`, `goal_alignment`, `retention_stall`). **Hard-blocks** high-risk turns (e.g., OTP/PAN/Aadhaar/card/money promise) with explicit human `Approve / Reject / Modify` resume control.
- **P0-8. Persistent Memory Cards ("Resume Where You Left Off"):** Stores status, last summary, extracted reference numbers, next action, due date, and snooze count across browser reloads.
- **P0-9. Adaptive Policy Engine (Closed-Loop Learning):** Contextual feedback weights updated from explicit (`👍/👎`, *"Simpler"*, *"Repeat"*, draft edit, firewall decision) & implicit (clarification re-ask, language switch, reminder snooze) signals. Automatically tunes: layout density & font scale, language/code-mix, spoken readback preference, step granularity, negotiation tone, and `Prism` confirmation threshold. Includes a collapsible **"Why KalNahi Adapted"** trace panel.
- **P0-10. Clean `MOCK_MODE=true` Adapter Layer:** Every Sarvam product isolated behind typed service interfaces with realistic mock fixtures, simulated latency, and error injection. Zero scattered mock checks in UI/routes.
- **P0-11. Spoken Recap (`Bulbul` TTS):** One-tap calm audio playback of task summary, notice explanation, or memory recap in the user's adapted language and pace.

### P1 — Important (High-Impact Polish, If Time Allows)
- **P1-1. Live Side-by-Side Adaptation Diff:** Visual pill showing before/after policy shift right after feedback (e.g., `Clarity: 0.42 → 0.78 | OTP Threshold: 0.65 → 0.45`).
- **P1-2. Exportable Case Pack:** Download clean Markdown/PDF summary of extracted bill facts, dispute letter, and full call transcript + firewall audit log.
- **P1-3. One-Click Demo Privacy Purge:** Button to wipe session data + clear demo history immediately.
- **P1-4. Auto-VAD (hands-free turn end)** in browser call so users don't even have to press stop while speaking.
- **P1-5. Playwright Smoke E2E Suite** covering all 3 seeded scenarios + firewall hard-block.

### P2 — Future Enhancements (Post-Hackathon Startup Roadmap)
- **P2-1. Real PSTN Telephony Integration:** Plug `Exotel` / `Plivo` / Sarvam `Voice Agents` phone numbers into `CallChannelAdapter`.
- **P2-2. Full Auth & Multi-Device Sync:** Swap `GuestAuthAdapter` for Supabase/OAuth sign-in using existing `user_id` column.
- **P2-3. WhatsApp Bot Intake:** Forward a PDF/voice note on WhatsApp directly into KalNahi.
- **P2-4. Family Trusted-Contact Escalations:** Optional push/WhatsApp alert to a caregiver when a senior hits a high-risk firewall block.
- **P2-5. Real Encrypted Document Vault:** Opt-in S3/R2 storage with virus scanning and user-controlled retention.
- **P2-6. Proactive Background Follow-Up Scheduler:** Cron/queue workers that surface due reminders and offer 1-tap re-calls.

---

## 5. Key User Stories & Acceptance Criteria

| ID | Story | Acceptance Criteria |
| :--- | :--- | :--- |
| **US-01** | As a judge, I want to try KalNahi immediately without signing up. | Landing directly opens workspace with 3 realistic seeded scenarios + blank composer. Session persists on refresh. |
| **US-02** | As a busy user, I want to vent two overlapping problems in one Hinglish voice note. | System transcribes speech, creates **2 linked tasks** sharing relevant entities, and shows their relationship clearly. |
| **US-03** | As a user receiving a confusing English bill/notice, I want to understand hidden fees and deadlines in Hindi/Marathi/Tamil. | Upload returns structured fields (amount, ID, due date, fees, risk flags) + plain-language summary + working `Bulbul` audio readback. |
| **US-04** | As a user dreading a refund call, I want KalNahi to negotiate live without leaking my OTP. | Live browser call runs turn-by-turn audio. When rep asks for OTP/card, `Prism` flags `sensitive_data_request >= threshold`, **blocks outgoing audio/text**, logs event in audit trail, and offers `Block & Deflect` / `I'll Take Over` / `Approve`. |
| **US-05** | As a user who clicks *"Explain simpler"* or repeats questions, I want KalNahi to automatically adapt future responses. | `adaptation_profiles` weights update in DB, UI shifts to clearer step-by-step layout / slower readback on subsequent render, and the Adaptation Trace displays the exact signal & delta. |
| **US-06** | As a developer/reviewer running without API credits, I want the entire app usable locally. | Setting `MOCK_MODE=true` enables full end-to-end flows (including file decode, intersecting split, live simulated call, OTP firewall block, TTS fallback, and policy updates) with zero external API keys. |

---

## 6. Non-Functional Requirements

- **Latency:** Mock mode turns < 600ms; live LLM/Prism turn target < 3.5s (with visible progressive status: *Listening → Checking Safety → Thinking → Speaking*).
- **Accessibility:** WCAG AA contrast; dynamic font-size scaling (`1.0x` → `1.2x` when adaptation favors clarity); full keyboard navigation; `aria-live` announcements on firewall alerts.
- **Security & Privacy:** Server-side API keys only; strict MIME & size validation (max 4 MB uploads); zero persistent raw sensitive documents in V1; PII redaction helper for logs; rate limiting on live AI endpoints; strict parameterized DB queries via Drizzle ORM.
- **Responsive Design:** Clean desktop split view (Task/Draft/Call + `Prism` Firewall HUD) and single-column tabbed flow on mobile (`375px+`).
- **Maintainability:** Clean separation between `ui/`, `domain/`, `services/sarvam/`, and `db/`; zero duplicated mock conditionals outside adapter factory.

---

## 7. Edge Cases, Error & Empty States

- **No tasks yet (blank new session):** Friendly minimal empty state with 3 one-click starter chips (*"Dispute delayed order"*, *"Decode confusing bill"*, *"Reschedule clinic call"*) + clear mic/upload CTA.
- **Unsupported or oversized file (a PDF over 4 MB, or `.exe`/`.zip`):** Rejected cleanly at client + server with human message listing accepted types (`PDF, PNG, JPG, WEBP`).
- **Blurry / unreadable document:** `Document AI` confidence below threshold → shows partial extracted fields with *"Couldn't read clearly — confirm these details or describe via voice"* prompt instead of hallucinating numbers.
- **Microphone denied / unavailable:** Graceful fallback to text-turn input inside the live call screen so judges without a mic can still test the entire call + `Prism` firewall.
- **Sarvam API timeout / 429 / out of credits:** Typed error boundary surfaces a clean actionable banner (*"Live Sarvam API credits exhausted / unavailable — retry or switch to Demo Simulation"*), never a white crash screen.
- **Audio autoplay blocked by browser:** Clear *"Tap to Play Response"* pill alongside live transcript.
- **Ambiguous safety threshold:** Borderline `Prism` score (`0.40–0.65`) triggers **Yellow Confirm** (ask user politely) rather than silently passing or falsely hard-blocking.
