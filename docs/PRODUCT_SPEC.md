# KalNahi — Product Specification

> **Status:** Draft v1.0 (Post-Discovery, Awaiting Architecture Approval)
> **Track:** Sarvam Year-End Hackathon — *Resolution 05: Stop Procrastinating*
> **Tagline:** *"कल नहीं — Not Tomorrow. Dump the task you've been putting off; KalNahi plans it, speaks for you safely, remembers every step, and learns how you work."*

---

## 1. Product Vision

**KalNahi** is an adaptive, voice-and-document-first **everyday execution agent** built for India. Instead of adding yet another to-do list that reminds you to do things you dread, KalNahi *takes the friction off your plate*: it reads messy Indian paperwork, breaks down **intersecting multi-part tasks** from a single Hinglish voice rant, drafts formal follow-ups, handles multilingual voice conversations with a **real-time calibrated `Sarvam Prism` Safety Firewall**, and **continuously adapts itself** to both the *nature of the task* and the *communication style of the user* — with zero manual mode switches.

---

## 2. Core Problem

People procrastinate not because they lack reminders, but because everyday real-world tasks in India have **high cognitive, linguistic, and trust friction**:

1. **Messy, fragmented inputs:** Blurred screenshots, dense English insurance/bank/utility PDFs, prescriptions, or overlapping problems stuffed into a single stressed voice note.
2. **Multilingual & phone-call dread:** Customer support, clinics, labs, and local service centers require back-and-forth Hinglish or regional-language calls full of holds, deflection, and scripts.
3. **Trust & privacy fear:** Nobody lets an AI act on real bills, bookings, or support calls if it might hallucinate consent or leak an OTP, Aadhaar, or card detail.
4. **Memory decay & abandoned follow-ups:** When a task spans days (wait for refund → reply to ticket → reschedule clinic), busy working adults drop the ball and older users easily lose track of what happened last.
5. **Rigid one-size-fits-all UI:** Traditional productivity apps force the same dense interface and verbose text onto everyone — whether it's a 26-year-old software engineer rushing between meetings or a 68-year-old parent who prefers calm, step-by-step spoken mother-tongue guidance.

---

## 3. Target Audience & Adaptive Approach

### Primary Audience (Confirmed)
- **Working Adults (18–50):** Juggling jobs, bills, refunds, appointments, service-center follow-ups, and family admin.

### Secondary High-Impact Segment (Confirmed)
- **Older Adults / Senior Citizens (60+):** Users who face lower memory retention, dense English paperwork, call anxiety, or high vulnerability to confusing/sensitive requests.

### No Manual Mode Switching — Adaptive Intelligence (Confirmed)
KalNahi **does not** force users to pick "Express Mode" vs. "Care Mode." Instead, **one unified Adaptive Policy Engine** dynamically shapes every interaction based on:
- **Inferred task characteristics:** urgency, financial/medical stakes, document density, single vs. intersecting multi-task graph.
- **Observed user signals (implicit + explicit):** preferred language / code-mix ratio (English, Hindi, Hinglish, Marathi, Tamil), frequency of *"explain simpler"* / repeat requests, reminder snoozes, manual draft edits, thumbs up/down feedback, and pauses/overrides on safety warnings.

This creates a **transparent, contextual feedback loop** (lightweight bandit / exponential-moving-average policy weights stored in DB — **not** opaque or unachievable model-weight RL training) that genuinely improves KalNahi's strategy, pacing, UI density, and safety strictness over time.

---

## 4. What Makes KalNahi Uniquely Better (USP)

| Existing Alternative | Where It Breaks for India | KalNahi's Winning USP |
| :--- | :--- | :--- |
| To-do / habit apps (Todoist, TickTick) | Only *reminds* you; you still have to read the PDF and make the call | **Actually executes** decoding, drafting, call negotiation, and follow-up tracking |
| US AI phone agents (Pine AI, Lindy AI) | English/US-only, opaque safety, assumes clean SaaS portals | **India-native**: Hinglish + Hindi/Marathi/Tamil voice, messy PDFs (`Document AI`), code-mixed calls |
| Generic LLM chatbots | Wall of text, forgets context across multi-day tasks, no calibrated risk check | **Intersecting Task Graph + Persistent Memory** ("Resume Where You Left Off") |
| Black-box "autonomous agents" | Terrifying to trust with real money/personal data | **Live `Sarvam Prism` Safety Firewall** with calibrated probabilities & instant hard-blocks on OTP/PAN/Aadhaar/money |
| Static UI apps | Same cluttered UI for a rushing 25-year-old and a 70-year-old parent | **Self-adapting presentation, voice pace & safety strictness** learned from real interaction signals |

---

## 5. Core User Journey (End-to-End Loop)

1. **Zero-Friction Entry:** Open directly into a 1-click Guest Workspace (no login wall, per hackathon guidelines) with 3 realistic preloaded demo scenarios *plus* blank intake.
2. **Messy Intake (Text, Voice, or Upload):** Drop a bill/notice PDF or screenshot, or hold the mic and vent in English/Hindi/Hinglish/Marathi/Tamil — even combining multiple unrelated or linked problems in one breath.
3. **Intelligent Decomposition & Reading:**
   - `Document AI` extracts key entities (amount, order/policy ID, due date, vendor, anomalies/hidden fees).
   - `Saaras` transcribes code-mixed speech.
   - `Sarvam 105B` splits intersecting problems into a **linked Task Graph** with concrete executable steps and plain-language summaries (`Mayura` translates where needed).
   - `Sarvam Prism` scores stakes, urgency, and initial adaptation profile.
4. **Action Execution (User Chooses or Launches):**
   - **Formal Draft:** Ready-to-copy email, WhatsApp follow-up, or dispute letter in the right tone & language.
   - **Live Multilingual Voice Call:** Browser-based live call (against an **AI Support Rep Simulator** or live user microphone) powered by `Saaras` + `Sarvam 105B` + `Bulbul`.
   - **Live `Prism` Safety Firewall HUD:** Scores *every turn* in real time (`goal_alignment`, `retention_stall`, `sensitive_data_request`, `financial_commitment`). When a trap appears (e.g., *"Sir OTP bata dijiye"*), KalNahi **hard-blocks** the turn instantly, mutes the response, displays the calibrated probability, and waits for explicit human approval.
5. **Memory & Feedback Loop:**
   - Saves a crisp **"Resume Where You Left Off"** memory card (outcome, reference ID, next due date, optional spoken recap via `Bulbul`).
   - Collects lightweight explicit (`👍/👎`, *"Simpler"*, *"Repeat"*, draft edit) & implicit signals (clarification re-asks, language switch, safety overrides) to **update the Adaptive Policy Engine** immediately for subsequent steps and future tasks.
   - Displays a transparent, collapsible **"Why KalNahi Adapted"** trace.

---

## 6. Success Criteria (Hackathon V1)

- **Judge Comprehension:** A judge understands KalNahi's entire value and sees a live `Prism` hard-block + adaptive change within **60 seconds** of opening the live link.
- **Technical Credibility:** Cleanly integrates **5 Sarvam AI products** (`Sarvam 105B`, `Sarvam Prism`, `Document AI`, `Saaras`+`Bulbul`, `Mayura`) behind isolated adapters with seamless `MOCK_MODE=true` ↔ live toggle.
- **Reliability:** Zero crashes across all 3 flagship workflows, graceful error/empty states, mobile-responsive layout, and verified unit + integration checks.
- **Demo Readiness:** Works smoothly with zero login wall, realistic seeded cases, and reproducible live + simulated call flows.

---

## 7. Explicit Non-Goals for V1

- Real `+91` PSTN mobile-network dialing (Exotel/Plivo/Twilio KYC & fees — isolated behind `CallChannelAdapter` for post-MVP).
- Actual model-weight fine-tuning or offline deep-RL GPU training (replaced with honest, auditable **contextual feedback policy weights**).
- Mandatory user signup/OAuth/password auth.
- Automated bank logins, UPI payments, or storing unredacted Aadhaar/PAN/card images.
- Native iOS/Android apps (responsive web app first).

---

## 8. Post-Hackathon Startup & Monetization Horizon (Exploratory / Unvalidated)

- **Freemium Consumer:** Free tier (document decoding + drafts + limited calls/month); Pro tier (₹199–₹499/mo) for unlimited live PSTN calling, WhatsApp bot forwarding, and family shared memory/safety alerts.
- **Caregiver / Elder-Care Plan:** Adult children subscribe for parents' bill/notice decoding, medication/appointment follow-up loops, and real-time scam/OTP escalation alerts.
- **B2B / SMB Admin Copilot:** Freelancers & SMEs chasing overdue invoices, vendor quotes, and GST/compliance deadlines.
