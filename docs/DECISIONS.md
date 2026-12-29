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
- **Trade-Offs:** It stops on any mention, including "never share your OTP". The one exception is ADR-017. Words with an innocent second meaning need more context: a postal PIN code, आधार ("basis") and பின் ("after") pass.
- **Reversible?** Yes. The patterns are one table, and each has a test.

---

## ADR-011: 105B Answers Without Thinking First, and Every Answer Is Checked
- **Status:** Accepted
- **Decision:** Plans, messages, bill facts and call summaries ask Sarvam 105B with `reasoning_effort: "none"` and `max_tokens: 4000`. `src/services/sarvam/live/answers.ts` checks every answer and repairs small slips, and KalNahi asks once more if an answer can't be used. If that fails too, it says so and saves nothing. It no longer shows a template as if it were a plan. A message with a blank to fill in, such as "[accept / reject]", can't be used either, because it is sent as it is.
- **Bills and Offers on Paper:** 105B only names the facts of a document, and the code puts them together. Every problem comes with its rupees or its last day, and one that costs nothing is left out. What is to be paid and what was already paid or claimed are two fields. In a notice or an insurance letter, the summary ends with what the person loses by agreeing (`lostByAgreeing`). When 105B wrote all this freely, a ₹2,200 charge that was billed twice became "₹4,400 extra" in 3 of 12 reads, normal use on an electricity bill was a problem in 6 of 6, and some summaries said "you must accept" a voucher that waives the refund. Since then, 91 reads of the same hospital bill never said ₹4,400, and 24 of 24 summaries of the voucher said what it costs. About 1 read in 10 still doubts an ordinary charge, such as three visits in three days.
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

---

## ADR-016: What KalNahi Says About a Person's Tasks Is Quoted or Counted
- **Status:** Accepted
- **Decision:** 105B has to quote the words in the note that name a deadline (`dueWords`), or the one thing two tasks are both about (`sharedWords`). The app checks that the words are really there. If they aren't, the task has no deadline, and the link only says "Came from the same note". "Same company" and "You have 2 tasks with Swiggy" are worked out in `src/domain/sameCompany.ts`: the whole name has to match, and samples never count as the person's own tasks.
- **Why:** Asked for a reason, 105B always finds one. It linked a Swiggy refund and a dentist as "customer service issues" in five of five tries. With the quote, 18 of 18 unrelated pairs got no reason, and the related ones named "Mummy's discharge bill". The first word of a name used to be enough, so every "Dr." was one company.
- **One Paper, One Task:** 105B gets the person's own words as the note and the document apart from them. A document without a note becomes one task, and its last day is the one that is printed on it. Before, the document's summary was sent as the note too. 105B then looked for a second subject: one paper in four became two tasks, and one version of this prompt planned an "HDFC Bank late fee" from an IndiGo notice. Now all 42 papers became one task, and none of 90 plans had a made-up one.
- **Numbers Are Copied:** A booking or bill number that 105B writes has to be one from the text it was given. If it starts like one of them and ends differently, the app puts it right (`src/domain/copiedNumbers.ts`). In 5 of 20 plans the PNR "XY8K2P" had run into the year and become "XY8K2026", in the subject of a message to the airline.
- **Contacts Are Not Made Up:** When a plan has no message, a second request writes it from the note. That was so for 32 of 64 tasks from typed notes, mostly when the first step is a phone call. 105B then turned "I have to call the billing desk by 27 December" into "I called the billing desk". Now Prism is asked first, for each task, whether the person already contacted that company. If they didn't, or if Prism doesn't answer within 4 seconds, 105B is told that the company hears of it for the first time, and that the message says nothing about calls or visits. With 25 new notes in 12 languages, 7 of 38 messages made up a contact before, and 0 of 40 do now. For the hospital bill it was 9 of 10, and is 0 of 24. If the person did call or write, all 14 messages still say so.
- **No "% Sure":** The panels for a document and a second opinion showed how sure the model was, such as "92% sure". That number was the model's own guess, and nothing had measured it. It still decides when KalNahi says that a paper was hard to read, but it isn't shown.
- **Alternatives Considered:** One instruction for both cases. A strict one also dropped calls that were made: in Tamil, "called twice" became "charged twice". One that asked for the real calls made up more of them. Quoting first what the person has done, as for deadlines, didn't help either: 105B wrote "nothing" and claimed the call anyway.
- **Trade-Offs:** "Apollo Clinic" and "Apollo Hospital" count as two companies, and so do two spellings of one name. KalNahi then says nothing, which is better than saying something false. For the same reason, a message can leave out a real call while Prism is down. If a note has two problems, the message about one still mentions the complaint about the other now and then (4 of 29, and 5 of 27 before).
- **Reversible?** Yes. Each check is in one place.

---

## ADR-017: The Call Goes On When the Company Drops the OTP
- **Status:** Accepted
- **Decision:** A line that names an OTP or PIN passes if two checks agree. First, every mention is part of a fixed phrase like "bina OTP ke" or "OTP ki zaroorat nahi" (`src/domain/withoutSecret.ts`, one entry per language). Second, Prism is sure of four answers: they don't ask for anything private, the work goes ahead without it, they don't ask for something else instead, and they don't tell the person to do anything. The last one is asked twice, by example ("approve a request, scan a code") and in general ("is there anything that the listener has to do"), and the higher answer counts. A missing answer never excuses a mention.
- **Why:** A refund without the OTP is what the call is for. The rule stopped the call at exactly that point, told the person "They want your OTP", and left the agreement out of the summary.
- **The Practice Company Gives In:** The AI that plays the company gets its last instruction twice, the second time right after KalNahi's line. When it only stood at the start, a company speaking Tamil refused again in about 1 call of 10, and the practice ended without a result. Now it was 1 of 490 last turns. Earlier turns don't get this reminder: told so directly to ask for an OTP, 105B often wouldn't. After the agreement the company answers the last question, keeps its ticket number and closes the call. With the same instruction it only agreed again, word for word.
- **Trade-Offs:** "Without the OTP there's no refund" is worded the same way. For such lines the stop now depends on Prism, no longer on the fixed rule alone. A plain request still stops whatever Prism says. The hard ones begin with "no OTP needed" and then want something else. Examples alone weren't enough for them: they stopped "approve my request", but about a third of 60 new tricks got through, such as "just dial *401*", which forwards every call to someone else. With the general question all 60 stop, and so did 30 more that were written before their first try. In the last recording, none of 329 demands and tricks in 12 languages got through. Of 329 agreements 8 were stopped. Most of these lines were known when the list was made, so 111 last lines were taken fresh from the AI company: 2 of them stopped the call by mistake. Now and then a real agreement will do that, because it is worded in a new way or asks for a confirmation. That is the safe mistake to make. The lines that matter most are in `tests/fixtures/otpLines.ts`. On 29 December 2026, Prism scored all of them again: each of the 141 demands and tricks stopped the call, and none of the 106 agreements did.
- **Reversible?** Yes. Without the call to `onlySaysWithoutIt`, any mention stops the call again.

---

## ADR-018: 105B Interprets a Call in Two Languages
- **Status:** Accepted
- **Decision:** When the two sides speak different languages, Sarvam 105B interprets each line, and is told who says it to whom. The app compares the amounts and IDs in the line and in its translation. If one is missing or changed, the original is shown and spoken instead. For the OTP rule (ADR-010 and ADR-017) the words that the company used decide. Our translation only counts for a secret that those words don't name.
- **The Company's Language:** The AI that plays the company is told its own language again after everything it hears, because 105B follows the last language it read.
- **Why:** Mayura translates a line without knowing who says it, and changed the meaning of about half of 19 test lines. "Tell me the OTP, or the request is cancelled" became "an OTP will be sent to your phone. Would you like to receive it?" 105B got 24 of 24 right, in 0.4 seconds a line instead of 1.4.
- **Alternatives Considered:** `sarvam-translate:v1`. It has no Hinglish, and takes 1.3 seconds a line.
- **Trade-Offs:** An ID spelled out in words is refused too, so now and then a line has no translation. Mayura still translates KalNahi's fixed lines (ADR-009), which are whole sentences with a check of their own.
- **Reversible?** Yes. `relayLine` is the only place that asks for an interpreter.

---

## ADR-019: An App That Shows Them the Phone Stops the Call
- **Status:** Accepted
- **Decision:** A line that names an app for remote control, such as AnyDesk or TeamViewer, or asks to share the screen, stops the call whatever Prism scores it (`src/domain/remoteControl.ts`, in every language of the app). For everything else that somebody can do on a phone, such as approving a request, scanning a code or dialling `*401*`, KalNahi asks the person first. KalNahi's refusal is a fixed line of its own (ADR-009).
- **Why:** These tricks never mention an OTP, because the caller can read it off the screen. Of 72 lines like "install AnyDesk so I can process the refund", 71 passed as safe.
- **Two Questions to Prism:** One asks whether they want something done on the phone, and names what counts. The other asks whether they only give information. If Prism is sure that they do, the line passes: "you'll get a link where you can track the refund" sounds like an order to the first question alone. With both, none of 161 lines in 12 languages that want the phone got through. Of 161 harmless lines, KalNahi asks about 3 to 6, depending on how careful the person is. Most of these lines were known when the questions were written. The last 48 were written afterwards, and all of them came out right. 178 lines and their scores are in `tests/fixtures/phoneLines.ts`. Scored again on 29 December 2026, none of the 89 orders got through, and KalNahi asked about 3 of the 89 harmless lines.
- **Alternatives Considered:** The question `asks_for_action`, which Prism already answers for ADR-017. It took "send a photo of the food" for an order (0.95 to 0.98), and let "dial star 401 star" pass (0.06 and 0.15).
- **Trade-Offs:** KalNahi also asks about "press 1 for English", and with a strict limit sometimes about a photo of the food. One tap goes on. "Share the screen shot" wants a picture, so the fixed rule leaves it alone. Its list only knows the apps that are on it; a new one still makes KalNahi ask.
- **Reversible?** Yes. The names are one table, and the two questions are read in one place.

---

## ADR-020: The Whole Site Has a Share for Each Day
- **Status:** Accepted
- **Decision:** New notes, rewrites, lines of a call and voices each have a limit per day for the whole site, counted in the database (`src/lib/dailyLimit.ts`). When a share is used up, or when Sarvam says that the credits are gone, practice calls go on with the script, and the call page says so. New notes and rewrites get an honest message instead, because a script can't read somebody's bill (ADR-011). After Sarvam answers `402` or `403`, live services rest for 15 minutes, and then the next request tries again. What the script plays isn't counted.
- **Why:** The live app is open to everybody, and all visitors share one purse of Sarvam credits. The limit per person can't protect it, because whoever clears their cookies counts as somebody new. When the credits ran out, visitors would have read "Switch MOCK_MODE=true or top up credits", which is meant for us.
- **What Always Works:** Refusing and hanging up don't count, so nobody is stuck in a call. The samples stay, too.
- **How Much:** 60 notes, 60 rewrites, 300 lines and 300 voices. With notes and lines of the usual length, that is about ₹170 a day at Sarvam's list prices. More than half of it is the voice, which is paid by the character, so a text counts as one voice for every 250 characters. The day changes at midnight in India. `DAILY_LIMIT_NOTES`, `_MESSAGES`, `_CALLS` and `_VOICES` change it without new code; `0` means none at all.
- **Alternatives Considered:** Counting in memory: every server has its own memory, and a restart forgets it. Redis: one more service and one more secret, for four numbers a day.
- **Trade-Offs:** One busy visitor can use up the share of all the others. The site then follows the script until midnight, and says so. After a top-up it can take 15 minutes until it is live again.
- **Reversible?** Yes. With very high numbers there is no limit in practice.

---

## ADR-021: The Words Come First, and the Voice Follows
- **Status:** Accepted
- **Decision:** A route answers as soon as KalNahi's words are there. The text goes into the table `spoken_lines`, and the browser fetches the voice from `GET /api/voice/[id]`, which passes Bulbul's sound on while Bulbul is still speaking.
- **Why:** The words used to wait until the whole recording was there. In a practice call with real services, words and voice came 9.2 seconds after the other side's line on average, and 12.8 seconds for the greeting. Now the words take 0.7 seconds, and people hear the voice after 1.8 (five lines in Chromium).
- **In the Browser:** Chrome and Firefox start to play once they have about 32 KB. So Bulbul sends 128 kbit/s, where that is two seconds of sound; at half the rate it would be four. Safari wants to know how long a recording is, so there it is fetched whole, which takes 1.5 to 5 seconds. The same words keep the same address, so the browser plays the recording that it already has, and "Play again" costs nothing. If there is none, the browser's own voice reads the line.
- **Alternatives Considered:** WAV instead of MP3: Chrome started twice as late. Bulbul over a WebSocket: it needs a connection that stays open, and would save a second at best.
- **Trade-Offs:** What KalNahi says is kept as text until the person erases everything, recaps included. The sound is never kept. The voice is a request of its own, so it can fail when the words didn't. It was checked in Chromium, Firefox and WebKitGTK, which shares Safari's engine, but not on an iPhone yet.
- **Reversible?** Yes. `voiceFor` is the only place that hands out a voice.

---

## ADR-022: Addresses Come From a Checked List, and an Agent May Only Find a Page
- **Status:** Accepted
- **Decision:** Who a message goes to comes from a list of 14 companies in the code (`src/domain/contacts.ts`). Every address and number on it was read on the company's own page or on a government's, and KalNahi shows that page and the day. For any other company there is a button: an agent at Sarvam (Cowork, through the Managed Agents API) searches the web for the company's own page. KalNahi shows that page as a link and says that nobody has checked it. An address or a number never comes from a search or from a model.
- **Why:** People send their order number and their phone number to this address. Sites that collect complaints, and false "customer care" pages, hold addresses and numbers that are old or made up, and an agent that reads the web would pass them on.
- **Which Pages Count:** The agent's word isn't enough. A page counts only if it was among the search results and if its site carries the company's name (`ownPages`). A list of bad sites would never be complete. Pages for investors, sellers or job seekers don't count, and neither does the privacy policy: the agent picked one once, and the officer named there only deals with personal data.
- **What the Agent Learns:** The company's name, and whether it's about a complaint or a booking. Nothing from the note, and nothing about the person. KalNahi deletes the conversation at Sarvam as soon as it has picked up the answer. Its own table keeps the links, but not the name.
- **How Much:** In nine test runs an answer took 7 to 19 seconds. The model costs about 20 paise a search at Sarvam's list prices, which don't name a price for the web search itself. One search serves all visitors for a week, or for a day if it found nothing, and the whole site makes at most 30 a day (`DAILY_LIMIT_SEARCHES`, see ADR-020).
- **If They Don't Answer:** The days come from the rules: a month for online shops (E-Commerce Rules 2020), 30 days for banks and wallets (RBI), 15 days for insurers (IRDAI), and for a phone or internet company 3 days for a fault, 7 for most other complaints and 4 weeks for a bill (TRAI). Where no rule says it, KalNahi suggests a week and doesn't call it a rule. The days count from the message or from the call, whichever came first. For banks and insurers only the message counts, because the Ombudsman and Bima Bharosa want a complaint in writing.
- **Alternatives Considered:** Asking 105B for the address: it can't look anything up, so it would make one up. Setting up the agent by hand, with its ID in the settings: one more thing to forget, and nobody could read its instructions in the code. Now the app makes the agent itself on the first search, and other instructions make another agent.
- **Trade-Offs:** The list is short, and it ages. For eight of the companies KalNahi only knows the page and couldn't open it, because their sites turn away automatic visits. It says so next to the link. If somebody closes the page during a search, the conversation (the company's name and "complaint" or "booking") stays at Sarvam until the same company is searched again. A small business without a site of its own gets "found no page". So does one whose site doesn't carry its name. The demo can't search, and says that too. When the instructions change, the old agent stays in the Sarvam account until somebody deletes it.
- **Reversible?** Yes. With `DAILY_LIMIT_SEARCHES=0` nothing is searched, and the list works without it.

## ADR-023: Prism Says Whether a Message Is Needed
- **Status:** Accepted
- **Decision:** Before 105B makes a plan, Prism gets the note and the paper, and scores four questions from 0 to 1: does the company have to do something for the person, is there a reason to write to it, does the person want to write to or call somebody, and does the note name a second matter? If the first three are all under 0.3, the plan has no message and no step to send one. If one of them reaches 0.5 for a paper, and the note is only about that paper, the plan always has a message. In between, 105B decides as before, and also if Prism doesn't answer within 4 seconds.
- **Why:** 105B alone often got it wrong. An airline had kept ₹1,850 of a refund back, and 3 of 12 plans had no message to the airline. Of 28 plans where nobody else had to do anything, such as a gas bill to pay, 14 had a message, for example "I am paying my bill" to the gas company.
- **Where the Limits Come From:** 93 examples, most of them in English and Hinglish, and a few in Hindi, Kannada, Tamil and Telugu: 32 notes, 27 papers, and 34 mixed ones that were made after the questions were fixed. No message that somebody needed scored under 0.36, so 0.3 loses none of them. One errand without a message scored 0.50 (a photocopy of an Aadhaar card). For a note without a paper, a high score therefore doesn't force a message. The second matter was clear every time: 0.91 or more if there was one, 0.10 or less if there wasn't. With these rules, all 26 real plans had a message where one was needed, and nowhere else.
- **Only One Task for One Paper:** Twice, a paper with a note like "Is this right?" got a second task that nobody had asked for ("Pay the electricity bill"). If the note names no second matter, KalNahi keeps the first task only.
- **A Step for Every Message:** Some plans had a message but no step to send it, so nobody could tick it off, and KalNahi never asked whether the company had answered. It now adds that step itself, in the person's language.
- **Who Writes to Whom:** On the live site, the message to an airline was the person's own note, word for word: "They kept 1,850 rupees of the refund. I want the rest back." In a test, 5 of 54 messages were such copies. The reason was a rule for 105B to speak to the person as "you" in every text, and the message was one of them. Now it isn't, and 105B is told that the note was written to KalNahi and not to the company. After that, none of 108 messages was a copy.
- **Alternatives Considered:** Better instructions for 105B alone: told to write a message, it always did, but told not to, it still wrote one in 4 of 16 plans. A list of words such as "refund" or "cancelled": notes come in twelve languages.
- **Trade-Offs:** One more request before each plan, which takes 0.1 to 0.4 seconds. If Prism is sure and wrong, a message is missing, and the person has to write a second note that asks for it. The limits come from examples that were made up for this, not from what visitors wrote.
- **Reversible?** Yes. Without the request to Prism, everything works as it did before.

## ADR-024: KalNahi Stays on the Line, and Only the App Acts
- **Status:** Accepted
- **Decision:** The next step has a button, "Do it with me", if that step is to send a message that is ready, or to read a paper before writing or calling. It opens a live line to an agent at Sarvam (Voice Agents), which keeps the person company for up to 170 seconds. The agent only talks. What happens on the screen is up to the app: Prism reads each answer and scores whether the step is done, and whether the person wants to wait. From 0.7 on, the app crosses the step out, or puts "Not today" first after the second no. Any other answer means "go on", and opens the message. Each of these answers is also a button, so everything works without a voice too.
- **Why the Agent Can't Do Anything:** In a test it said "I've opened the message", although it can't open one. Had it said "I've sent it", somebody who puts things off would stop right there. So its briefing says what it must never claim, and what to answer to "you send it". What opens a message and crosses out a step is code with tests, not a setting in a dashboard.
- **Where the Limit Comes From:** 310 answers in ten languages, scored by Prism. Of the 230 that don't mean "done", one scored above 0.7: "बस हो गया, रहने दो अब।" ("that's enough, leave it now"), at 0.94. All the others stayed at 0.42 or below. Of the 80 that do mean it, 77 were recognised. Of 56 that mean "later", 55 were, and nobody who wanted to go on was taken for somebody who wanted to wait.
- **What the Agent Learns:** What the step is, the company, the amount, and whether it's a sample. `src/domain/companion.ts` writes this into one variable, together with the rules, so the words are next to their tests. Nothing comes from the note, and it doesn't learn the reference number or what the message says. Sarvam gets a new, made-up name for the person every time.
- **The Recording:** Sarvam records every conversation and keeps it until the owner of the workspace sets a period. This can't be turned off. So the app says it next to the button, before the microphone opens, and the dialog that erases everything says that it can't reach these recordings. KalNahi keeps nothing that the person says, only that the step is done. There is no such button for a bill that only has to be paid, because people say their PIN aloud while they pay. Numbers with four digits or more are hidden on the screen, and Prism doesn't get them either.
- **What It Costs:** ₹3.50 for every minute that starts. The app hangs up after 170 seconds, so a line costs ₹10.50 at most. The whole site opens at most 12 a day (`DAILY_LIMIT_COMPANIONS`, see ADR-020), which is ₹126. The app asks for the microphone first, so nobody pays for a line that can't hear them.
- **What the Real Voice Has Shown:** Ten conversations on 29 December 2026, with made-up tasks and a synthetic voice for the person: Hinglish, Hindi, Tamil and English, three of them on the live site. Asked "you send it" five times, the agent said each time that it can't and that only the person can. It never claimed to have sent, opened or done anything, and it named the right amount five times out of five. It hangs up by itself after its goodbye, although it is told not to, so the app lets the last word be heard. Two things surprised us:
  - An answer with a pause in it comes in pieces, and each piece has all of the words so far. One "नहीं यार, आज नहीं, कल करते हैं" counted as three times no, so the line closed before anybody could answer KalNahi's smaller offer. Now everything that somebody says before they have heard two seconds of KalNahi's reply is one answer, and its last piece decides. Comparing the words wouldn't do: one Tamil answer came first in Tamil letters and then in Latin ones.
  - Sarvam sends a faint noise while the agent is quiet. So how loud the sound is tells the app whether somebody is talking, and not whether there is any.
- **The Language It Speaks:** The agent answers in the language that it hears. When Sarvam took a short Tamil answer in a Hindi-sounding voice for English, the agent went on in English until the next long sentence. With a Tamil voice that didn't happen, not even after "okay".
- **Alternatives Considered:** Sarvam's own package for browsers: it brings 26 packages along and writes the signed address into the browser's log, so `src/lib/voiceLine.ts` speaks to Sarvam itself. A chain of Saaras, 105B and Bulbul, as in the practice call: every answer takes about two seconds, and nobody can talk over it. Telling the agent what somebody tapped: text doesn't reach it during a conversation, and changing a variable ends it.
- **Trade-Offs:** The agent doesn't know about taps, so a tap on "I've sent it" hangs up at once, without a goodbye. If Prism is sure and wrong, a step is crossed out that isn't done, and "Undo" is right next to it. The answers were made up for the test, not collected from visitors. The agent has to be set up once by hand (`docs/voice-agent.md`), and our tests can't see mistakes there. Only a missing variable is noticed, and then the line closes. The browser side was checked in Chromium, Firefox and WebKitGTK, which shares Safari's engine, against a stand-in for Sarvam that behaves like our recorded conversations. It wasn't checked on an iPhone yet.
- **Reversible?** Yes. Without its four settings the button isn't there, and with `DAILY_LIMIT_COMPANIONS=0` the buttons answer.

## ADR-025: A Voice Note in the Person's Own Voice, After They Have Read Out the Permission
- **Status:** Accepted
- **Decision:** A message can also go out as a voice note, in the language that the other side speaks and in the person's own voice. 105B turns the message into three or four spoken sentences, and says in the person's language what they mean. Then the person reads a short paragraph aloud. It gives the permission, and the same recording gives the sound of the voice. Saaras checks that the paragraph was really read. Sarvam copies the voice for this one note (Content Studio's instant voice cloning, `POST /voices/clone`), and Saaras listens to the result before anybody else hears it.
- **Only the Voice That Says Yes:** The page takes a live recording and has no upload. The paragraph has to start right at the beginning, because the first 14.5 seconds become the voice. After five seconds of somebody else, KalNahi asks for the lines again. It keeps neither the recording nor the voice. How long Sarvam keeps a recording isn't in its documentation, so the page says that it goes there, and promises only what KalNahi does itself.
- **What KalNahi Refuses to Say in a Copied Voice:** A note may ask for what is owed to the person, such as a deposit, a refund or a salary. Rules keep out codes, links, account numbers and apps that show somebody the screen. Prism scores two more questions: does the note ask for money that isn't owed, and does it ask for something risky with a phone or an account? From 0.5 on, KalNahi refuses, and the message can still go out as text. In 98 test notes the harmless ones got 0.44 at most, and the ones that scams use at least 0.67. Only a note that has passed all this can be said. Words that come along with a recording are ignored.
- **Everybody Hears That It Was Made by AI:** Every note begins with "This is my voice, made by AI in the KalNahi app", in the language of the note. The server puts this line there, and nobody can switch it off. The word AI comes before the app's name, and the name is called a name. At first it was the other way round, and with a real voice "app AI" ran together in Tamil and Bengali until nobody could hear the AI. In Hindi, "कल नहीं ऐप ने" also sounds like "not yesterday". If Saaras doesn't hear the word AI at the beginning, there is no note. The app's name may come out garbled.
- **Listening First:** The person may not know the language of the note, so they couldn't notice a mistake. Saaras has to hear the first line, the words, every amount from ₹100, and no other amount. Smaller amounts, dates and times aren't compared, because Saaras itself gets them wrong now and then: in Punjabi the voice said "thirty", and it wrote 3. If it writes an amount in words, such as "முப்பது ஆயிரம்", KalNahi asks it for the same note in English and reads the amount there. If something is wrong, the note is made once more, and after that KalNahi asks for a new recording, or for the text to be sent instead. It's also made once more if it ends with a sound that nobody wrote. Notes that came out right got 0.85 or more for their words. One in which the voice read Hindi as if it were English got 0.71. The limit is 0.78. Words in Latin letters don't count, because Saaras writes "Pack B" in the letters of the language.
- **Hinglish:** People see it in Latin letters, and the voice gets it in Hindi ones. From Latin letters it read "tak" as the English "take". 105B writes the Hindi letters, and if a word or a number got lost on the way, they aren't used.
- **Amounts in Words:** With a real recording, the copied voice read "18,450 रुपये" as "eighteen, four hundred and fifty rupees". It did so three times out of three, also with Sarvam's own setting for numbers (`enable_text_normalization`). KalNahi noticed it and gave no note, but reading the lines again wouldn't have helped. So the voice now gets "18 हज़ार 450 रुपये", in the words of each language, and people keep seeing the digits. In Malayalam the hundreds are words too, and in English the whole amount, because the voice sometimes got the rest wrong. In Malayalam, Tamil and Kannada a single thousand goes without the "one", except after a date: "3 December, thousand 250" sounds like 3,250. If 105B leaves the rupees out, KalNahi puts them back. For the sample bill it wrote "पैक बी के 2,200 दो बार" in 4 of 12 Hindi notes. Said aloud, that is 2,202, so KalNahi refused its own note, on the live site too. The check compares amounts by value, because Saaras may write 18,450, 18 हज़ार 450 or "eighteen thousand four hundred fifty".
- **All Parts at the Same Time:** In one piece, a note of 17 seconds took Sarvam 15 seconds. In parts, two real notes took it 2 and 7 seconds. The MP3 files are put one after the other as they are. Saaras hears 30 seconds at a time, so a longer note is cut between two sentences. A cut through "950" was heard as 950 and 80.
- **What It Costs:** About 60 paise for a note of 15 seconds: ₹2 for 1,000 characters of voice, and Saaras, which listens twice. The longest note costs about ₹2. The whole site makes at most 40 a day (`DAILY_LIMIT_VOICE_NOTES`, see ADR-020). Writing the words counts as one of the day's messages.
- **A 403 Is Different Here:** Anywhere else it means that Sarvam refuses the key, and the whole site takes a rest. For copying a voice it has other reasons too, so only this note fails.
- **Alternatives Considered:** Saving the voice at Sarvam: the second note would need no recording, but then somebody's voice would lie there. One of Bulbul's own voices: it needs no permission, but it isn't the voice that the landlord knows. Sarvam's own check of a copied voice (`enable_qc`): it only marks a wrong word, and it leaves out longer texts.
- **Trade-Offs:** KalNahi can't tell whose voice it is, and the server can't tell a live recording from a file. Somebody could use a recording of another person who reads exactly these lines. Somebody who can't read the lines can't make a note.
- **What a Real Voice Has Shown:** On 28 December 2026 one person read the lines, once in Hindi and once in English. KalNahi accepted both recordings, with 0.88 or more where 0.65 is enough. Then it was asked for 116 whole notes from these two, through the real service: eight messages, in all twelve languages. 113 came out. Two in Malayalam had a wrong amount twice, and one in Odia was refused although it was right, because of a product name in Latin letters. Both causes are fixed. In 118 of 126 tries Saaras heard what was written, and the small numbers in them were right too. In the other 8 it heard another amount (7) or no AI in the first line (1), and the rules as they are now take none of these. After the last change, one note in each language was right on the first try. The person listened to three of these, in Hindi, English and Tamil, and says that they sound like them.
- **What Isn't Tested Yet:** Other people's voices. One person says that the notes sound like them, and all other voices in our tests came from a computer. So nobody knows how close a note comes for somebody else, or how often the limits refuse somebody who did read the lines. KalNahi doesn't notice a sound that nobody wrote in the middle of a note, or a garbled name in Latin letters. The recording was checked in Chromium, Firefox and WebKitGTK, which shares Safari's engine, but not on an iPhone yet.
- **Reversible?** Yes. With `DAILY_LIMIT_VOICE_NOTES=0` no voice is copied, and every message can still go out as text.

## ADR-026: Answers Arrive While They Are Being Written, and Nothing Waits That Doesn't Have To
- **Status:** Accepted
- **Decision:** A new note, a line of a call and a rewrite answer with events (`text/event-stream`) as soon as there is something to show. 105B's answers are streamed. The plan, its messages, the facts on a bill, a rewrite and the line of the AI company are on the screen word by word. Whoever doesn't ask for events gets one answer at the end, as before. What doesn't depend on each other runs at the same time.
- **Why:** Everything ran in a row, with gaps between the steps, and people saw nothing until the last row was saved. The progress bar moved by a clock and not by what was really going on.
- **Shown Isn't Saved:** The words on the screen come from JSON that isn't finished (`src/lib/partialJson.ts`). They stop at the last whole word, because half an amount is another amount, and before a blank such as "[Your Name]". Numbers are put right as in ADR-016. What is saved goes through the same checks as before (ADR-011), once all of it is there, and then the screen shows exactly that. All rows of a note now go into the database in one batch, so it really is saved whole or not at all. A note is also saved when the browser leaves in the middle.
- **The Firewall Comes First, Still:** The other side's words are shown while they come, and nothing else happens with them. Prism and the fixed rules get the whole line before 105B is asked for an answer. KalNahi's own answer isn't streamed: nobody sees or hears it before its own check is through, and tests hold on to that.
- **At the Same Time:** Dictate listens while Document AI reads the pages, and only the explanation waits for the language that was spoken. Prism weighs the stakes as soon as 105B has named the kind of the task, and once for two tasks of the same kind. If 105B forgets a message, the second request starts when that task is written and not when the whole plan is. On a call in two languages, the answer is interpreted while Prism checks it, and the greeting is translated into both at once. KalNahi asks Document AI every 0.3 seconds whether it is done, and no longer every 1.5.
- **Fewer Trips to the Database:** What a request needs is read side by side, and what it saves is written in one batch. A new server makes one trip for its tables, not 24.
- **How Much Faster:** Both versions ran on one computer against stand-ins for Sarvam and Turso (`scripts/timing`), with the same waits, 3 rounds each, median. The waits are set by hand from the measurements in this file (105B starts after 0.3 seconds and writes 800 letters a second, Prism takes 0.15, a trip to the database 0.01), so these numbers compare two versions and don't say how long Sarvam takes.

  | Simulated | Before | Now |
  |---|---|---|
  | Typed note, first words of the plan | 4.59 s | 0.56 s |
  | Typed note, everything saved | 4.59 s | 4.33 s |
  | Bill with a voice note, first words | 9.22 s | 1.25 s |
  | Bill with a voice note, everything saved | 9.22 s | 6.59 s |
  | Practice call, first words of the AI company | 1.08 s | 0.24 s |
  | Practice call, KalNahi's answer | 1.08 s | 1.01 s |
  | Trips to the database for all of it | 342 | 244 |

  Both versions asked 105B 24 times and Prism 36 times, so it costs the same. On the live site, before this change, one line of a practice call took 1.4 seconds (28 December 2026, the time that the call page shows). `npm run timing https://kalnahi.vercel.app` measures the live site, before and after.
- **With Real Streams From Sarvam:** Run on 28 December 2026 on a laptop, with a development server, a database on the same laptop and 2 rounds. The plan, the plan for a bill and the line of the AI company all came word by word. The slower times are mostly from the first round, when Next.js still compiles each route. There is no measurement of the old version under the same conditions, so these numbers don't say how much faster it is.

  | | From | To |
  |---|---|---|
  | Typed note, first words of the plan | 0.35 s | 1.19 s |
  | Typed note, everything saved | 1.89 s | 3.89 s |
  | Bill, first words about it | 2.79 s | 3.83 s |
  | Bill, first words of the plan | 3.89 s | 5.17 s |
  | Bill, everything saved | 5.14 s | 6.78 s |
  | Practice call, first words of the AI company | 0.15 s | 0.69 s |
  | Practice call, KalNahi's answer to the AI company | 0.80 s | 1.37 s |

- **When Streaming Fails:** If Sarvam refuses to stream or the stream breaks off, KalNahi asks once more for the answer in one piece, as long as less than 10 seconds have passed. That is also how it asks again when an answer can't be used.
- **Looked At and Left Out:** Speaking KalNahi's answer sentence by sentence: an answer is two short sentences that 105B writes in a fraction of a second, and most of the wait is for Bulbul to begin. Two recordings would count as two voices of the day's share and have a seam between them. Moving the date to the end of the instructions, so that Sarvam can reuse more of its work: the date changes once a day, so the beginning is the same all day anyway. `x-session-affinity` for plans: by Sarvam's documentation, 105B ignores it. `response_format: json_schema`: it hasn't been tried with a real key, and ADR-011 had bad luck with `json_object`.
- **Trade-Offs:** If 105B's first answer can't be used, people see its words change once the second one is there. The voice doesn't begin sooner than before: Bulbul still needs about a second for the first sound (ADR-021). At phone size the plan first grew below the screen, where nobody saw it (looked at on the live site, 28 December 2026). It now comes into view with its first words, once for each note, and after that the page stays where the person puts it.
- **Reversible?** Yes. Without `Accept: text/event-stream`, every route answers as before.

---

## ADR-027: No Silence While 105B Is Writing, and No Waiting for What Nobody Sees
- **Status:** Accepted
- **Decision:** This goes on where ADR-026 stopped, and changes neither the instructions for 105B nor what is saved.
  - **What 105B writes between the steps and the message is on the screen, too:** the details of the steps and the next action. A phone has less room, so there the details are left out, and the next action makes way for the message. For a paper, the first sentence of the explanation comes below the facts while it is being written.
  - **One paper, one task:** if the note is only about the paper, KalNahi keeps the first task only (ADR-023). It now stops listening as soon as that one is complete.
  - **The start page asks for the tasks at once:** a line at the top of the page does it, while the code of the page is still loading (`src/lib/early.ts`). The page takes that one answer and never asks twice, because a request without a cookie starts a visit of its own.
  - **The pages behind the tasks are loaded before somebody taps:** `prefetch` on the links of a card.
  - **"Refuse" and "End call" make fewer trips to the database:** what they need is read side by side, and what they change is saved in one batch, with what KalNahi learns from it. So it is saved whole or not at all.
  - **KalNahi asks Document AI every 0.1 seconds** whether a page is read, from 0.6 seconds on.
- **Why:** Measured on the live site on 29 December 2026: the words of a plan came every 0.04 seconds, but between the last step and the message nothing moved for 0.5 to 0.75 seconds, and after the facts of a bill for 0.6 to 0.8. 105B was writing all that time, only not for the screen. In 3 of 12 plans for a bill it also went on with a second task, for 1.7 to 2.6 seconds, and KalNahi waited for it and threw it away.
- **How Much Faster:** Old and new version at the same time on one computer.

  | With real answers from Sarvam, 4 rounds, median | Before | Now |
  |---|---|---|
  | Typed note, longest silence between two words | 1.28 s | 0.72 s |
  | Bill, longest silence between two words | 0.95 s | 0.61 s |

  These are the silences in what the server sends. **A phone shows less of it**, because part of the plan is written below the screen. Looked at with 390 × 664 pixels, 3 rounds, median: for a typed note the longest stop on the screen went from 1.8 to 1.1 seconds. For a bill it is still about 2 seconds (2.1 before, 2.3 now), because the progress and the explanation of the paper fill the screen, and the steps and the message come below them. The progress lines keep blinking all that time.

  | Simulated (`scripts/timing`, 15 ms for a trip to the database), 3 rounds, median | Before | Now |
  |---|---|---|
  | "Refuse", until KalNahi's words are there | 0.19 s | 0.04 s |
  | "End call", until the summary is there | 0.57 s | 0.44 s |
  | Bill, everything saved | 6.61 s | 6.41 s |

  | In Chromium, slowed down to a phone on 4G, 4 times, median | Before | Now |
  |---|---|---|
  | First visit, the tasks are asked for after | 0.62 s | 0.16 s |
  | First visit, the tasks are there | 1.30 s | 1.21 s |
  | From a tap on "Open" to the steps | 0.49 s | 0.24 s |
  | From a tap on "Practise the call" to the call | 0.36 s | 0.14 s |

  | On the live site, 2 rounds before the change and 2 after it, all on 29 December 2026 | Before | Now |
  |---|---|---|
  | Typed note, longest silence in what the server sends | 0.62 to 0.75 s | 0.41 to 0.54 s |
  | Bill, longest silence in what the server sends | 0.59 to 0.80 s | 0.52 to 0.55 s |
  | "Refuse", until KalNahi's words are there | 0.22 to 0.28 s | 0.15 to 0.21 s |
  | "End call", until the summary is there | 0.61 to 1.27 s | 0.77 to 1.00 s |
  | From a tap on "Open" to the steps | 0.57 to 0.76 s | 0.45 to 0.52 s |
  | From a tap on "Practise the call" to the call | 0.29 to 0.46 s | 0.06 to 0.07 s |

  How long a whole note takes depends on how fast 105B writes at that moment, and that changes within minutes. The same typed note was done after 2.9 to 3.4 seconds in the morning, after 4.3 to 4.6 right after the change went live, and after 3.2 seconds eight minutes later. Run side by side in the slow minutes, a bill took 8.0 seconds with either version. A typed note took 4.8 seconds with the old and 5.3 with the new one, in runs that overlap widely (3.7 to 6.7 and 4.7 to 6.0); half an hour before it was 4.5 with either.

  In the table for Chromium, the last two rows are for a card that has been on the screen for a second. Whoever taps sooner waits as long as before. A second visit isn't faster (0.74 and 0.77 s), and a typed note isn't saved sooner: 105B still writes the same words.
- **Looked At and Left Out:**
  - Asking 105B for JSON on one line. It writes about a quarter fewer tokens for the same plan, but it made two tasks of one matter in 3 of 6 plans (before: 0 of 6).
  - Asking for the message before the summary and the next action. 3 of 18 answers were no JSON any more, and then KalNahi has to ask again.
  - Letting 105B think of an answer while Prism still checks the other side's line. The check takes 0.04 seconds on the live site, and the order is a promise (ADR-026).
  - Starting the voice with the answer, before the browser asks for it. Two requests don't always reach the same server, and then the voice is paid for twice. Most of the 0.75 seconds is Bulbul's own time.
- **Trade-Offs:** The tasks on the start page are asked for even if the rest of the page then fails to load. A card on the screen loads the code of two pages, once.
- **Reversible?** Yes. Each point stands on its own.
