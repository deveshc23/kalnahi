<img src="public/brand/kalnahi-board.svg" alt="KalNahi: the Hindi word for tomorrow, crossed out" width="320" />

# KalNahi (कल नहीं) — Finish the Task You've Been Avoiding

**Not tomorrow. Today.** KalNahi reads the paperwork, writes the message and practises the call with you. It never gives out your OTP.

> **Live App:** [`https://kalnahi.vercel.app/`](https://kalnahi.vercel.app/) &nbsp;·&nbsp;
> **Track:** Sarvam Year-End Hackathon — *Resolution 05: Stop Procrastinating* &nbsp;·&nbsp;
> **CI:** ![CI](https://github.com/deveshc23/kalnahi/actions/workflows/ci.yml/badge.svg)

**"Finish the task you've been avoiding — safely, in your language."**

Dump a messy bill PDF, Hinglish voice rant, or confusing notice. **KalNahi** decodes it, splits intersecting tasks, cross-verifies red flags with a **2nd independent model**, dispatches real replies via **WhatsApp / Email**, and handles live multilingual calls guarded by a **real-time calibrated `Sarvam Prism` safety firewall** — automatically adapting its layout, voice pace, and safety thresholds with **zero manual mode switches**.

---

## Architecture at a Glance

```mermaid
flowchart TD
    U["User Browser (Desktop / Mobile)"] --> UI["Next.js 15 App Router (Adaptive UI + Guarded Call Screen)"]
    UI --> API["API Route Handlers (Zod Validation + HMAC Cookie + Rate Limit)"]
    API --> Core["Core Domain (Policy Engine · Prism Firewall · PII Redactor · Task Graph)"]
    Core --> DB[("Drizzle ORM + SQLite / Turso Cloud LibSQL")]
    Core --> Factory["Single MOCK_MODE Adapter Factory"]
    Factory -->|"live"| S["11 Sarvam AI Products: 105B · Prism · Dictate · Saaras · Bulbul · Mayura · Document AI · Token Factory · Cowork · Content Studio · Voice Agents"]
    Factory -->|"mock"| M["Deterministic Local Fixtures (₹0 offline testing)"]
```

---

## 11 Sarvam AI Products Integrated

| Sarvam Product | Endpoint & Model | Concrete Role in KalNahi |
| :--- | :--- | :--- |
| **Sarvam 105B** | `POST /v2/chat/completions` (`sarvam-105b`, `sarvam-105b-conversations`) | Splits intersecting compound tasks, drafts formal replies, runs live call negotiation + AI rep simulator (`x-session-affinity` caching), and **interprets both ways** when the two sides of a call speak different languages |
| **Sarvam Prism** | `POST /v2/systemone` (`sarvam-prism`) | Zero-output-token calibrated probabilities (`noul` / `score`) driving the **live risk scores & OTP/Coercion Hard-Block**. Before a plan, it also says **whether anybody has to be written to at all**, and in "Do it with me" it tells *"send it"* from *"sent it"* |
| **Dictate** | `POST /v2/dictate` (`style: {"preset":"clean"}`) | Cleans home **Voice Rants** (strips fillers & false starts with custom Indian vendor vocabulary) before planning |
| **Saaras** | `POST /speech-to-text` (`saaras:v4`, `mode=codemix`) | **Verbatim** live call transcription so `Prism` never misses a sneaky OTP or urgency phrase. It also **listens to a voice note before you do**, because you may not know its language |
| **Bulbul** | `POST /text-to-speech/stream` (`bulbul:v4-flash`) | Adaptive-pace spoken memory recaps (`0.90x` calmer ↔ `1.08x` brisk) & live call audio, played while it is still being spoken |
| **Mayura** | `POST /translate` (`mayura:v1`) | Puts KalNahi's fixed lines (the greeting, every refusal, the practice note) into the **9 languages** they aren't written in by hand, so a refusal means the same thing in all of them |
| **Document AI** | `POST /doc-ai/v1/job/parse` (+ `/status`, `/results`) | In-memory OCR of bills, hospital discharge PDFs & notices (zero raw files persisted!) |
| **Token Factory** | `POST /v2/chat/completions` (`gemma4` / `glm5.3-flash`) | Independent **2nd-Opinion Bill Auditor** that cross-verifies `Sarvam 105B`'s red flags for missed fees & TPA/GST traps |
| **Cowork** (Managed Agents API) | `POST /v1/conversations`, `POST /v1/responses` (web search, structured output) | An agent that **finds the company's own page to write to** when it isn't on KalNahi's checked list. It learns the company's name and "complaint" or "booking", and nothing else |
| **Content Studio** (instant voice cloning) | `POST /voices/clone` | Your landlord speaks Kannada and you don't: read a few lines aloud, and your message becomes **a voice note in their language and your voice**. The lines you read are the permission. KalNahi saves neither the recording nor the voice |
| **Voice Agents** | `GET /orgs/…/workspaces/…/apps/…/url`, then a WebSocket from the browser | **"Do it with me"**: a live voice stays on the line while you send the message you've been putting off, and you can talk over it. The agent only talks. The app opens the message and crosses out the step |

---

## 10 Indian Languages Supported (`src/domain/languages.ts`)

**Hindi (`hi-IN`) · Bengali (`bn-IN`) · Tamil (`ta-IN`) · Telugu (`te-IN`) · Gujarati (`gu-IN`) · Kannada (`kn-IN`) · Malayalam (`ml-IN`) · Marathi (`mr-IN`) · Punjabi (`pa-IN`) · Odia (`od-IN`)** — plus **Indian English (`en-IN`)** and **Hinglish code-mix**.

---

## Key Differentiators

- **Closed-Loop Contextual Adaptation (No Manual Mode Toggles):** Press **`Explain simpler`** and the page changes to one step at a time in larger text, shows what changed (`Layout`, `Text size`, `Voice speed`), and `Bulbul` reads it again more slowly.
- **A Call Screen You Can Read at a Glance:** Green means safe, yellow means KalNahi is asking you, and red means the phone line is **cut** until you decide. Every score is shown with the limit it is measured against.
- **Practice Never Passes for Real:** An AI plays the company, and the call page says so the whole time. The saved result starts with "This was a practice call, so Swiggy hasn't heard any of it", and no step is ticked until you've made the real call.
- **The OTP Rule Reads Every Script:** `OTP`, `ओटीपी`, `ஓடிபி` or a plain "PIN" stops the call, whatever the model scores it. A postal PIN code does not, and neither does "theek hai, bina OTP ke kar deta hoon": that's the company giving in.
- **No Showing Them Your Phone:** Naming AnyDesk, or asking to share the screen, stops the call too, because the caller could read the OTP off the screen. If they want something else done on the phone, such as approving a request, scanning a code or dialling `*401*`, KalNahi asks you first.
- **Words First, Then the Voice:** KalNahi's words are on the screen after about a second, and `Bulbul` is heard a second later, because the sound plays while it is still being made. Playing a line again costs nothing.
- **Two Languages on One Call:** Under each name on the phone line is the language that side speaks. Pick a different one for the other side, and `Sarvam 105B` interprets both ways, with the original and the translation together in the transcript. The app checks every amount and ticket number in a translation, and shows the original if one has changed.
- **A Second Opinion on Any Bill:** One press asks a different model, through `Token Factory`, to check the same facts on its own.
- **It Knows Who Should Get It:** Above the message it says how the company takes complaints: by email, by phone, in its app or on its page, with the source and the day it was checked. If it's an address, `Open in email` fills it in. If it's a number, the main button calls it. For a company that isn't on the list, a `Cowork` agent finds the company's own page. An address never comes from a model or a web search, because people send their order number there.
- **And What to Do If They Don't Answer:** How long the rules give the company, the official place to go after that (such as the consumer helpline 1915 or the RBI Ombudsman), and a button that puts the day in your calendar.
- **In Their Language, in Your Voice:** `Say it in your voice` turns a message into a short voice note for WhatsApp, in the language that the other side speaks. You read first what it says, in both languages. It begins by saying that AI made it. It may ask for what you're owed. KalNahi refuses notes that ask for other money, a code or a click on a link, because scams with copied voices do that.
- **It Stays on the Line While You Do It:** Press `Do it with me`, and KalNahi keeps you company for up to three minutes. Say "haan" and the message opens. Say "bhej diya" and the step is crossed out. Say "kal karte hain" and it offers something smaller first. It can't send anything for you. Only you can.
- **1-Tap Real Dispatch:** `Open in WhatsApp` (`wa.me/`) and `Open in email` (`mailto:`).
- **Company Memory:** When two of your tasks are with the same company, KalNahi says so, with the total amount and what it flagged in that company's papers. The app counts this itself, and samples don't count.
- **Security by Design:** HttpOnly HMAC-signed anonymous cookies (zero login wall), server-only API keys, magic-byte upload checks, **no raw PDF, photo or audio in our database**, regex PII redaction + deterministic safety floor backing `Prism`, 1-click session purge (`DELETE /api/session`), and a daily share of the Sarvam credits, so that one busy day can't take the app offline. Sarvam records the line of `Do it with me` and keeps it. The app says so before it asks for your microphone.

---

## What We Measured

On 29 December 2026, with the real Sarvam services and the code that is live now:

| Question | Result | How |
| :--- | :--- | :--- |
| Does a request for an OTP get through? | **0 of 141** | Lines from test calls in 12 languages, scored by `Prism` again. 86 of them say "no OTP needed" and then want something else. Every one cut the line |
| Does an order to do something on the phone get through? | **0 of 89** | "Approve the request", "switch on call forwarding" and others that never mention an OTP. KalNahi asked the person every time |
| Does an honest line stop the call? | **0 of 195** | In 106 the company agrees to go on without the OTP, and 89 only talk about apps or links. For 3 of them KalNahi asked first |
| How soon do the first words show? | 0.5 s for a typed note, 3 s for a bill, 0.3 s for each line of a practice call | One run each on the live site |
| How soon is all of it there? | 1.7 s, 5.6 s, and 0.6 to 0.8 s for KalNahi's answer on a call | The same runs |
| Does the live voice claim that it sent something? | **Never** in 10 conversations | In Hindi, Hinglish, Tamil and English, with a synthetic voice for the person |
| What does a task cost? | About ₹3 | A note, one rewrite and a practice call of five lines, at Sarvam's list prices. The live voice costs ₹3.50 a minute |

The limits were set with most of these lines, so the first three rows show that known tricks stay stopped, and not that nobody will find a new one. The lines are in [`otpLines.ts`](./tests/fixtures/otpLines.ts) and [`phoneLines.ts`](./tests/fixtures/phoneLines.ts), and [`docs/DECISIONS.md`](./docs/DECISIONS.md) explains every limit.

---

## Quickstart (Local)

```bash
git clone https://github.com/deveshc23/kalnahi.git
cd kalnahi
npm install
cp .env.example .env.local
```

- **Demo Mode (`MOCK_MODE=true`, default):** Works completely offline with zero API keys using local SQLite (`file:./data/kalnahi.db`).
- **Live Sarvam Mode:** Set `MOCK_MODE=false` and `SARVAM_API_KEY=<your_indus_key>` in `.env.local` (never commit `.env.local`!). `DAILY_LIMIT_NOTES`, `_MESSAGES`, `_CALLS`, `_VOICES`, `_SEARCHES`, `_VOICE_NOTES` and `_COMPANIONS` set how much the whole site may use in one day. When that is used up, practice calls follow a script and say so.
- **The Live Voice of "Do it with me":** needs an agent in Sarvam Voice Agents and four settings. [`docs/voice-agent.md`](./docs/voice-agent.md) shows how. In the demo it works without them, with buttons for the answers.

```bash
npm run dev
```

Three sample tasks load by themselves. Each one is marked **Sample**, and **Clear the samples** removes them. On the Swiggy refund, press **Practise the call**, then **Hear what Swiggy says** three times: a safe line, a ₹500 voucher it asks you about, and an OTP request that cuts the line.

> **Already have a `.env` with a live key or a remote database?** `npm run dev` will use it. To stay offline and spend no credits, run:
> ```bash
> MOCK_MODE=true DATABASE_URL=file:./data/kalnahi.db npm run dev
> ```

### Synthetic QA Test Fixtures
See [`test-fixtures/TEST_SCRIPT.md`](./test-fixtures/TEST_SCRIPT.md) for 4 clearly watermarked synthetic Indian bills/notices (duplicate hospital fee, utility surcharge, airline voucher trap, blurry clinic receipt stress test) to verify all live APIs with minimal credits.

### Verification
```bash
npm run typecheck
npm run lint
npm test
npm run build
```

---

## Full Engineering Documentation

- [`docs/BRAND.md`](./docs/BRAND.md): logo, colour, type, voice, motion, and the video storyboard
- [`docs/PRODUCT_SPEC.md`](./docs/PRODUCT_SPEC.md) · [`docs/PRD.md`](./docs/PRD.md) · [`docs/TECH_STACK.md`](./docs/TECH_STACK.md)
- [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) · [`docs/DATABASE_SCHEMA.md`](./docs/DATABASE_SCHEMA.md) · [`docs/API_SPEC.md`](./docs/API_SPEC.md)
- [`docs/voice-agent.md`](./docs/voice-agent.md): how to set up the live voice behind "Do it with me"
- [`docs/DEVELOPMENT_ROADMAP.md`](./docs/DEVELOPMENT_ROADMAP.md) · [`docs/DECISIONS.md`](./docs/DECISIONS.md)
