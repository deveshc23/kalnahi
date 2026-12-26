<img src="public/brand/kalnahi-board.svg" alt="KalNahi: the Hindi word for tomorrow, crossed out" width="320" />

# KalNahi (कल नहीं) — Finish the Task You've Been Avoiding

**Not tomorrow. Today.** KalNahi reads the paperwork, writes the message and makes the call. It never gives out your OTP.

> **Live App:** [`https://kalnahi-d5ti.vercel.app/`](https://kalnahi-d5ti.vercel.app/) &nbsp;·&nbsp;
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
    Factory -->|"live"| S["8 Sarvam AI Products: 105B · Prism · Dictate · Saaras · Bulbul · Mayura · Document AI · Token Factory"]
    Factory -->|"mock"| M["Deterministic Local Fixtures (₹0 offline testing)"]
```

---

## 8 Sarvam AI Products Integrated

| Sarvam Product | Endpoint & Model | Concrete Role in KalNahi |
| :--- | :--- | :--- |
| **Sarvam 105B** | `POST /v2/chat/completions` (`sarvam-105b`, `sarvam-105b-conversations`) | Splits intersecting compound tasks, drafts formal replies, runs live call negotiation + AI rep simulator (`x-session-affinity` caching) |
| **Sarvam Prism** | `POST /v2/systemone` (`sarvam-prism`) | Zero-output-token calibrated probabilities (`noul` / `score`) driving the **live risk scores & OTP/Coercion Hard-Block** |
| **Dictate** | `POST /v2/dictate` (`style: {"preset":"clean"}`) | Cleans home **Voice Rants** (strips fillers & false starts with custom Indian vendor vocabulary) before planning |
| **Saaras** | `POST /speech-to-text` (`saaras:v4`, `mode=codemix`) | **Verbatim** live call transcription so `Prism` never misses a sneaky OTP or urgency phrase |
| **Bulbul** | `POST /text-to-speech` (`bulbul:v4-flash`) | Adaptive-pace spoken memory recaps (`0.90x` calmer ↔ `1.08x` brisk) & live call audio |
| **Mayura** | `POST /translate` (`mayura:v1`) | Live **cross-language call relay** across **10 scheduled Indian languages** + English & Hinglish: you read your language, the other side hears theirs, and refusals follow the same rule |
| **Document AI** | `POST /doc-ai/v1/job/parse` (+ `/status`, `/results`) | In-memory OCR of bills, hospital discharge PDFs & notices (zero raw files persisted!) |
| **Token Factory** | `POST /v2/chat/completions` (`gemma4` / `glm5.3-flash`) | Independent **2nd-Opinion Bill Auditor** that cross-verifies `Sarvam 105B`'s red flags for missed fees & TPA/GST traps |

---

## 10 Indian Languages Supported (`src/domain/languages.ts`)

**Hindi (`hi-IN`) · Bengali (`bn-IN`) · Tamil (`ta-IN`) · Telugu (`te-IN`) · Gujarati (`gu-IN`) · Kannada (`kn-IN`) · Malayalam (`ml-IN`) · Marathi (`mr-IN`) · Punjabi (`pa-IN`) · Odia (`od-IN`)** — plus **Indian English (`en-IN`)** and **Hinglish code-mix**.

---

## Key Differentiators

- **Closed-Loop Contextual Adaptation (No Manual Mode Toggles):** Press **`Explain simpler`** and the page changes to one step at a time in larger text, shows what changed (`Layout`, `Text size`, `Voice speed`), and `Bulbul` reads it again more slowly.
- **A Call Screen You Can Read at a Glance:** Green means safe, yellow means KalNahi is asking you, and red means the phone line is **cut** until you decide. Every score is shown with the limit it is measured against.
- **Practice Never Passes for Real:** An AI plays the company, and the call page says so the whole time. The saved result starts with "This was a practice call, so Swiggy hasn't heard any of it", and no step is ticked until you've made the real call.
- **The OTP Rule Reads Every Script:** `OTP`, `ओटीपी`, `ஓடிபி` or a plain "PIN" always stops the call, whatever the model scores it. A postal PIN code does not.
- **Two Languages on One Call:** Under each name on the phone line is the language that side speaks. Pick a different one for the other side, and `Mayura` translates both ways, with the original and the translation together in the transcript.
- **A Second Opinion on Any Bill:** One press asks a different model, through `Token Factory`, to check the same facts on its own.
- **1-Tap Real Dispatch:** `Open in WhatsApp` (`wa.me/`) and `Open in email` (`mailto:`).
- **Cross-Session Vendor Memory:** Flags repeat issues and red flags across past bills in pure SQL.
- **Security by Design:** HttpOnly HMAC-signed anonymous cookies (zero login wall), server-only API keys, magic-byte upload checks, **zero raw PDF/audio persistence**, regex PII redaction + deterministic safety floor backing `Prism`, and 1-click session purge (`DELETE /api/session`).

---

## Quickstart (Local)

```bash
git clone https://github.com/deveshc23/kalnahi.git
cd kalnahi
npm install
cp .env.example .env.local
```

- **Demo Mode (`MOCK_MODE=true`, default):** Works completely offline with zero API keys using local SQLite (`file:./data/kalnahi.db`).
- **Live Sarvam Mode:** Set `MOCK_MODE=false` and `SARVAM_API_KEY=<your_indus_key>` in `.env.local` (never commit `.env.local`!).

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
- [`docs/DEVELOPMENT_ROADMAP.md`](./docs/DEVELOPMENT_ROADMAP.md) · [`docs/DECISIONS.md`](./docs/DECISIONS.md)
