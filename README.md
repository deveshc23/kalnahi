# KalNahi (कल नहीं) — Adaptive Everyday Execution Agent

> Built for the **Sarvam Year-End Hackathon** (*Resolution 05: Stop Procrastinating*).
> *"Not Tomorrow. Dump the bill, notice, or Hinglish voice rant you've been putting off — KalNahi splits intersecting tasks, decodes paperwork, drafts formal follow-ups, negotiates safely with a live **Sarvam Prism** firewall, and learns how you work."*

---

## Why KalNahi Is Different

- **Zero manual mode switches — Real Contextual Adaptation:** One unified engine serves busy working adults (18–50) and older parents (60+) alike. It continuously adapts layout density, font scale, spoken readback pace, step granularity, call firmness, and safety thresholds from task stakes + implicit/explicit feedback signals (*"Explain simpler"*, audio replays, draft edits, snoozes, firewall decisions).
- **Intersecting Task Decomposition:** Drop one messy compound Hinglish voice note (e.g., *"Mummy's hospital bill looks wrong AND reschedule Dr. Kulkarni's Friday call"*) — KalNahi splits it into linked tasks sharing extracted context.
- **Live Multilingual Call Studio + `Sarvam Prism` Safety Firewall:** Browser-based live call studio (`Saaras v4` → `Sarvam Prism` → `Sarvam 105B Conversations` → `Bulbul v4-flash`) scoring every turn with calibrated System-1 probabilities. **Hard-blocks OTP, PIN, CVV, Aadhaar, PAN, and coercive tactics** before a word leaks.
- **Privacy-First Zero-Login Sandbox:** Instant guest access via HttpOnly HMAC-signed session cookie. Uploaded PDFs/audio are processed in memory — raw sensitive files are **never** persisted.

---

## Sarvam AI Products Integrated

| Product | Endpoint & Model | Role in KalNahi |
| :--- | :--- | :--- |
| **Sarvam 105B** | `POST /v2/chat/completions` (`sarvam-105b`, `sarvam-105b-conversations`) | Intersecting task decomposition, formal drafts, live call negotiation, AI Support Rep simulator (`x-session-affinity` prompt caching) |
| **Sarvam Prism** | `POST /v2/systemone` (`sarvam-prism`) | Single-pass calibrated probabilities (`noul` / `score`) for task stakes and real-time Safety Firewall HUD |
| **Saaras** | `POST /speech-to-text` (`saaras:v4`, `mode=codemix`) | Multilingual & Hinglish voice rant + live call turn transcription |
| **Bulbul** | `POST /text-to-speech` (`bulbul:v4-flash`) | Adaptive-pace spoken memory recaps and live call replies |
| **Document AI** | `POST /doc-ai/v1/job/parse` (+ status/results) | Parses bills, notices, hospital discharge PDFs into structured fields & red flags |
| **Mayura** | `POST /translate` (`mayura:v1`) | Colloquial & code-mixed translation across **10 Indian languages** (Hindi, Bengali, Tamil, Telugu, Gujarati, Kannada, Malayalam, Marathi, Punjabi, Odia) + Indian English & Hinglish |

### Supported Languages (`src/domain/languages.ts`)
10 scheduled Indian languages natively powered by Sarvam's `saaras:v4`, `bulbul:v4-flash`, and `mayura:v1`:
**Hindi (`hi-IN`) · Bengali (`bn-IN`) · Tamil (`ta-IN`) · Telugu (`te-IN`) · Gujarati (`gu-IN`) · Kannada (`kn-IN`) · Malayalam (`ml-IN`) · Marathi (`mr-IN`) · Punjabi (`pa-IN`) · Odia (`od-IN`)** — plus **Indian English (`en-IN`)** and **Hinglish code-mix**.

---

## Quickstart (Local — Zero Credits Needed First)

```bash
git clone <your-repo-url>
cd kalnahi
npm install
cp .env.example .env.local
```

### Option 1: Demo Simulation Mode (Default — `MOCK_MODE=true`)
Works completely offline with zero external keys or API credits, using local SQLite (`file:./data/kalnahi.db`).

```bash
npm run dev
```
Open `http://localhost:3000` — 3 realistic Indian scenarios load automatically. Click **Call** on the Swiggy refund card and tap **Next AI Support Rep Turn** 3 times to watch the **Sarvam Prism** firewall catch the retention stall and **HARD-BLOCK** the OTP trap!

### Option 2: Live Sarvam AI Mode (`MOCK_MODE=false`)
Edit `.env.local` (never commit `.env.local`!):
```env
MOCK_MODE=false
SARVAM_API_KEY=your_indus_api_key_here
```
Restart `npm run dev`. Every adapter switches cleanly from mock fixtures to live Sarvam endpoints via `src/services/sarvam/index.ts`.

---

## Verification & Quality Checks

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

---

## Documentation Suite

Full product discovery, PRD, architecture diagrams, DB ERD, API specs, roadmap, and ADRs live in [`docs/`](./docs):
- `docs/PRODUCT_SPEC.md`
- `docs/PRD.md`
- `docs/TECH_STACK.md`
- `docs/ARCHITECTURE.md`
- `docs/DATABASE_SCHEMA.md`
- `docs/API_SPEC.md`
- `docs/DEVELOPMENT_ROADMAP.md`
- `docs/DECISIONS.md`
