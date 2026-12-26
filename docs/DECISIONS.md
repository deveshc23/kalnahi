# KalNahi — Architectural Decision Records (ADRs)

Every significant product or technical decision is recorded here with rationale, alternatives considered, trade-offs, and reversibility.

---

## ADR-001: Adaptive Policy Engine Instead of Manual Mode Switching
- **Status:** Accepted (User Confirmed Direction)
- **Decision:** Do **not** build a manual `Express Mode` vs `Care Mode` toggle. Use a single unified engine with a **Contextual Feedback Policy Engine** (lightweight EMA/bandit weights persisted per `(session_id, task_category)`) that adapts UI density, font scale, language, spoken readback, step granularity, negotiation tone, and `Prism` safety thresholds automatically from task stakes + implicit/explicit user signals.
- **Why:** Users have *intersecting* tasks and changing needs (e.g., a 30-year-old navigating an unfamiliar hospital insurance notice needs clearer step-by-step support just like a senior). Manual modes add friction and miss real-world nuance.
- **Alternatives Considered:** (a) Manual Express/Care toggle (rejected by user); (b) Offline RLHF / fine-tuning model weights (infeasible in 4.5 days with 1,000 starter credits and zero training dataset).
- **Trade-Offs:** Less flashy than claiming "deep RL", far more honest, explainable, deterministic, and genuinely working on turn 2.
- **Reversible?** Yes — policy engine sits in `src/domain/policyEngine.ts` and can later swap in a learned contextual bandit model with zero API changes.

---

## ADR-002: Browser Turn-Based Audio Behind `CallChannelAdapter` (No PSTN in V1)
- **Status:** Accepted (User Confirmed)
- **Decision:** Execute live multilingual voice calls inside the browser (`MediaRecorder` → `Saaras` → `Prism` → `Sarvam 105B` → `Bulbul`) with both **AI Support Rep Simulator** and **Human Mic** modes, isolated behind `CallChannelAdapter`.
- **Why:** Real `+91` PSTN dialing requires paid Exotel/Plivo/Twilio accounts, multi-day Indian KYC, and TRAI compliance — unacceptable risk in a 4.5-day sprint.
- **Alternatives Considered:** Raw WebRTC (STUN/TURN NAT failures behind college/office Wi-Fi); PSTN dialing (KYC blocker & cost).
- **Trade-Offs:** Turn-based cadence instead of full-duplex telephony interruption, in exchange for 100% browser reliability and ₹0 cost.
- **Reversible?** Yes — `CallChannelAdapter` makes PSTN / Sarvam `Voice Agents` telephony a plug-in upgrade for post-hackathon V2.

---

## ADR-003: Single Full-Stack Next.js (TypeScript) Monolith
- **Status:** Accepted (Proposed for User Final Approval)
- **Decision:** Use one Next.js (App Router, TypeScript) repository for UI, REST API routes, domain logic, and Sarvam adapters.
- **Why:** Solo developer, 4.5 days, HTTP-only AI integrations. Eliminates CORS, duplicate schemas, dual deploys, and free-tier Python cold starts.
- **Alternatives Considered:** Next.js + FastAPI (Python) split architecture.
- **Trade-Offs:** Gives up official `sarvamai` Python SDK (uses clean typed REST `fetch` clients instead); gains ~2x shipping velocity and rock-solid Vercel hosting.
- **Reversible?** Yes — domain logic and Sarvam adapters are isolated TypeScript modules.

---

## ADR-004: Drizzle ORM + SQLite (Local) / Turso LibSQL (Prod)
- **Status:** Accepted (Proposed for User Final Approval)
- **Decision:** Store relational state via Drizzle ORM targeting a local SQLite file in development and Turso cloud LibSQL in production.
- **Why:** Zero-Docker offline dev + zero cold-start serverless prod + ₹0 free tier + strict relational integrity across tasks, links, call turns, firewall audits, and policy weights.
- **Alternatives Considered:** Supabase Postgres (extra setup friction for offline local dev); MongoDB (poor fit for relational task graphs & audit joins); browser `localStorage` only (fails cross-request server-side session security & auditability).
- **Trade-Offs:** Slightly smaller built-in ecosystem than Supabase (no bundled auth/storage); cleaner portability and faster local onboarding.
- **Reversible?** Yes — Drizzle supports migrating to PostgreSQL with minimal repository changes.

---

## ADR-005: No Mandatory Login Wall (HMAC-Signed Anonymous Session Cookie)
- **Status:** Accepted (Aligned with Hackathon Guidelines)
- **Decision:** Open straight into a functional Guest Workspace with 3 preloaded realistic scenarios, scoped by an HttpOnly, SameSite=Lax, HMAC-signed anonymous `kalnahi_session` cookie. Keep nullable `user_id` column on `SESSIONS`.
- **Why:** Hackathon guidelines require judges to test the live app doing its main job without requiring auth. Signed cookies prevent cross-session IDOR without adding login friction.
- **Alternatives Considered:** Clerk/NextAuth mandatory login (kills judge engagement); trusting client-supplied `session_id` (insecure IDOR).
- **Trade-Offs:** Sessions stay tied to one browser until OAuth is added in P2.
- **Reversible?** Yes — swap `GuestAuthAdapter` for real OAuth post-MVP.

---

## ADR-006: Zero Raw File Persistence (Metadata-Only Document Storage)
- **Status:** Accepted (Proposed for User Final Approval)
- **Decision:** Stream uploaded bills/notices/audio straight to `Document AI` / `Saaras` in memory; persist **only** sanitized metadata, structured extracted JSON, and redacted summaries in the DB.
- **Why:** Minimizes privacy liability when users test real bills/invoices, eliminates S3/R2 setup cost and orphan file cleanup in V1.
- **Alternatives Considered:** S3 / Cloudflare R2 / Supabase Storage buckets.
- **Trade-Offs:** Users can't re-download original uploaded PDFs in V1.
- **Reversible?** Yes — abstracted behind `StorageAdapter` for opt-in encrypted vaults in P2.

---

## ADR-007: `MOCK_MODE=true` Twin Adapter Boundary
- **Status:** Accepted (Mandatory)
- **Decision:** Isolate all 5 Sarvam integrations behind typed interfaces in `src/services/sarvam/types.ts`, switching between deterministic mock fixtures and live HTTPS clients via one environment flag (`MOCK_MODE`).
- **Why:** Sarvam dashboard currently shows `0.00 Credits left`; keeps development, testing, and open-source reviewer onboarding 100% unblocked without risking broken UI or leaked keys.
- **Alternatives Considered:** Hardcoding mock `if` branches in routes/UI (rejected — messy and bug-prone).
- **Trade-Offs:** Requires keeping mock response shapes strictly synced with live API schemas (enforced by shared Zod validation).
- **Reversible?** Permanent architectural standard.

---

## ADR-008: One Line as the Brand, and Colour Only for Meaning
- **Status:** Accepted
- **Decision:** Build the identity on the *shirorekha*, the line that finishes a Hindi word. It strikes out कल in the logo, fills in as steps get done, joins linked tasks, and is the phone line on calls. Yellow means "your move", red means "refused", green means "safe". Type is **Anek**, self-hosted and split by script. Details are in `docs/BRAND.md`.
- **Why:** The product and the firewall both come down to saying *nahi*, so one gesture can carry both. Prism's three verdicts map directly to signal colours. Anek covers all 10 languages plus Latin in one family.
- **Alternatives Considered:** Saffron on cream (its orange was almost the same as the firewall's "confirm" amber); `next/font/google` (needs the network at build time, which already broke a build); Noto per script (ten families that don't match).
- **Trade-Offs:** About 1 MB of font files in the repository. A page downloads only the scripts it shows.
- **Reversible?** Yes. Colours, type and motion are tokens in `src/app/globals.css`.

---

## ADR-009: KalNahi's Greeting and Refusals Are Fixed Lines
- **Status:** Accepted
- **Decision:** The opening line and every refusal come from `src/domain/callScripts.ts`, chosen by what was asked: a secret, pressure, a part refund, or a payment. Hindi, English and Hinglish are written by hand. Mayura translates the rest, and KalNahi falls back to Hinglish if the translation fails or loses the reference number.
- **Why:** A refusal must not depend on a language model. One generic reply also answered a voucher offer with a line about OTPs.
- **Trade-Offs:** One extra translate request for the greeting and for each refusal, only in the nine languages without a written script.
- **Reversible?** Yes. Add a language to `callScripts.ts` and Mayura is no longer called for it.

---

## ADR-010: The OTP Rule Reads Every Script
- **Status:** Accepted
- **Decision:** `findSecret` in `src/domain/redactor.ts` recognises OTP, PIN, CVV, Aadhaar, PAN, card, password and verification-code requests in Latin letters and in all ten Indian languages. A match stops the call whatever Prism scores it.
- **Why:** The guaranteed rule only knew the Latin spelling "OTP", so `ओटीपी` or a plain "PIN" depended on the model's score alone.
- **Trade-Offs:** It stops on any mention, including "never share your OTP". Words with an innocent second meaning need more context: a postal PIN code, आधार ("basis") and பின் ("after") pass.
- **Reversible?** Yes. The patterns are one table, and each has a test.

---

## ADR-011: 105B Answers Without Thinking First, and Every Answer Is Checked
- **Status:** Accepted
- **Decision:** Plans, messages, bill facts and call summaries ask Sarvam 105B with `reasoning_effort: "none"` and `max_tokens: 4000`. `src/services/sarvam/live/answers.ts` checks every answer and repairs small slips, and KalNahi asks once more if an answer can't be used. If that fails too, it says so and saves nothing. It no longer shows a template as if it were a plan. A message with a blank to fill in, such as "[accept / reject]", can't be used either, because it is sent as it is.
- **Offers on Paper:** Before the summary of a document, 105B writes down what the person loses by agreeing (`lostByAgreeing`). Without that, a few summaries said "you must accept" a voucher that waives the refund. With it, none of nine did.
- **Why:** Thinking counts towards `max_tokens`. With the old limit of 1,800, three of five answers spent 1,799 tokens on thinking and came back empty. With thinking off, all 56 test answers were complete, most of them within 5 seconds.
- **Alternatives Considered:** Only raising the limit to 6,000 (2 of 3 answers usable, 9 to 21 seconds); `response_format: json_object` (2 of 3 usable, and one changed the order number); `reasoning_effort: "low"` (0 of 3 usable).
- **Trade-Offs:** Sarvam's API reference doesn't list `none` for 105B, although it works. If that changes, answers will be cut off again, and `sarvam_answer_unusable` will show up in the logs.
- **Reversible?** Yes. It is one setting in `askForJson`.

---

## ADR-012: One Note Is at Most 4 MB, and Photos Are Made Smaller in the Browser
- **Status:** Accepted
- **Decision:** A file and a voice note together can be up to 4 MB. The browser turns any photo over 1.5 MB into a JPEG of about 4.5 megapixels before it sends it (`src/lib/photo.ts`). A PDF over 4 MB is refused as soon as it is added, with a hint to add a photo of the page instead.
- **Why:** Vercel refuses a request over 4.5 MB before KalNahi sees it. The old limit of 10 MB let an ordinary phone photo through, and it then failed with "That didn't work. Try again."
- **Alternatives Considered:** Uploading straight to file storage. That would keep people's bills on a server, which ADR-006 rules out.
- **Trade-Offs:** Very small print on a large poster could get lost. An A4 page keeps about 200 dots per inch, which is enough to read a bill.
- **Reversible?** Yes. Both limits are constants.

---

## ADR-013: Calls Are Practice, and Everything Saved From One Says So
- **Status:** Accepted
- **Decision:** KalNahi doesn't phone anyone yet: an AI plays the company, or the person does. The call page says so the whole time. The saved result starts with a fixed line such as "This was a practice call, so Swiggy hasn't heard any of it", written by hand in Hindi, English and Hinglish and translated by Mayura for the rest. A practice call ticks no step, and the spoken recap stays about the real task. If nobody answered before it ended, 105B isn't asked for a summary, because it makes up a whole conversation.
- **Why:** The AI makes up ticket numbers and dates. Saved without a label, they told people to wait three days for a refund that nobody had asked Swiggy for.
- **Trade-Offs:** "Call Swiggy support" used to be ticked after a call. Now the person ticks it once they've made the real one.
- **Reversible?** Yes. Once KalNahi can phone a company, a real call can tick the step and keep its ticket number.

---

## ADR-014: Samples Are Labelled, and Recognised by the Note They Came From
- **Status:** Accepted
- **Decision:** The three sample tasks carry a "Sample" tag on their card, on their page and in the Finished list. "Clear the samples" removes them and leaves the person's own tasks alone. A task is a sample when its original note is one of the three fixed notes in `src/domain/samples.ts`.
- **Why:** The samples load on the first visit, so that nobody starts with an empty page. Without a label, a stranger's hospital bill sat next to the person's own tasks and looked just as real.
- **Alternatives Considered:** An `is_sample` column. It needs a migration of a live database, and samples that people already have would stay unlabelled.
- **Trade-Offs:** Changing the wording of a sample's note removes the label from samples loaded before the change.
- **Reversible?** Yes. A column can replace `isSample()` without touching the screens.

---

## ADR-015: A Rewrite Starts From the Message on the Page
- **Status:** Accepted
- **Decision:** Asking for a message in another language, tone or channel sends 105B the latest version, with the edits the person saved. The note is used only for a task's first message.
- **Why:** Every rewrite used to be a new message made from the note. That lost the person's edits, and about half of the messages in Indian languages got a fact wrong: "I cancelled the order", when Swiggy had. Starting from the message, none of the last 25 test rewrites changed a fact.
- **Alternatives Considered:** More instructions about who did what. They fixed the Swiggy message and broke others: a passport message asked the landlord for money.
- **Trade-Offs:** A mistake in the first message is carried into its rewrites, until the person corrects it.
- **Reversible?** Yes. Leave out `currentMessage`, and messages are written from the note again.
