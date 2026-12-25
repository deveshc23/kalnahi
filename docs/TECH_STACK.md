# KalNahi — Technology Stack Selection

> **Goal:** Simplest production-grade stack that maximizes **solo developer velocity (4.5 days)**, keeps **hackathon infra at ₹0**, delivers **rock-solid live demos**, and cleanly scales if KalNahi becomes a startup.

---

## 1. Recommended Stack

| Layer | Choice | Role |
| :--- | :--- | :--- |
| **Framework (Full-Stack)** | **Next.js (App Router, TypeScript)** | UI, SSR, REST API Route Handlers, and SSE streaming in **one** repository & deployment |
| **Styling & UI System** | **Tailwind CSS + shadcn/ui + Lucide Icons** | Calm, trustworthy fintech-grade UI with CSS-variable-driven adaptive density & typography |
| **Validation & Typing** | **Zod + strict TypeScript** | Shared schemas across forms, API boundaries, DB writes, and Sarvam adapter responses |
| **Database & ORM** | **Drizzle ORM + SQLite / LibSQL (Turso)** | Local file DB (`file:./data/kalnahi.db`) with zero setup; Turso cloud LibSQL in prod with **identical schema** |
| **AI / Voice / Doc Platform** | **Sarvam AI REST APIs** (`105B`, `Prism`, `Document AI`, `Saaras`, `Bulbul`, `Mayura`) | Core intelligence behind typed adapters + `MOCK_MODE=true` twin adapters |
| **Browser Audio** | **Web Audio API / MediaRecorder** | Reliable cross-browser mic capture + audio playback behind `CallChannelAdapter` |
| **File Storage (V1)** | **In-memory processing + Metadata-only persistence** | Zero raw Aadhaar/bill retention risk; behind `StorageAdapter` for future S3/R2 |
| **Testing** | **Vitest** (unit/integration) + **Playwright** (optional P1 E2E) | Fast, native TypeScript tests for policy math, firewall rules, API routes, and mock adapters |
| **Logging & Rate Limit** | **Structured Redacted Logger + In-memory/DB sliding limiter** | Safe telemetry (zero PII/keys logged) + protects Sarvam credits from abuse |
| **Hosting & CI/CD** | **Vercel (Hobby) + Turso (Free) + GitHub Actions** | Instant git-push deploys, global edge delivery, zero cold-start surprises |

---

## 2. Why This Stack (Decision Rationale)

### Why Single Full-Stack Next.js instead of Next.js + FastAPI (Python)?
We aren't training PyTorch models locally — every AI capability (`Sarvam 105B`, `Prism`, `Document AI`, `Saaras`, `Bulbul`, `Mayura`) is called over **HTTP/JSON or multipart REST APIs**. Adding a separate FastAPI server would introduce:
- Two repositories/build pipelines and CORS configuration
- Free-tier cold starts (Render/Railway sleep for 30–60s — *fatal* when a hackathon judge clicks your link!)
- Duplicate data validation models (Pydantic + TypeScript)

TypeScript end-to-end means **one schema (`zod`), one deploy, zero glue bugs**, and our contextual bandit / adaptive policy engine is ~60 lines of clean, unit-tested TypeScript.

### Why Drizzle ORM + LibSQL (Turso) instead of Supabase/Postgres or MongoDB?
- **Relational integrity matters:** Tasks, intersecting task links, call turns, `Prism` firewall audits, feedback events, and adaptive policy weights are naturally relational.
- **Zero-friction local dev:** Runs locally via `file:./data/kalnahi.db` with **no Docker, no local Postgres install, no external account required**.
- **Seamless cloud prod:** Flipping `DATABASE_URL` to Turso (`libsql://...`) runs cleanly on Vercel serverless without connection-pool exhaustion.
- **Low switching cost:** Drizzle supports PostgreSQL with minimal repository-layer updates if a post-hackathon startup adopts Supabase/RDS.

### Why Browser Turn-Based Audio instead of Raw WebRTC / PSTN?
- Raw WebRTC requires STUN/TURN infrastructure and fails behind strict corporate/college Wi-Fi NATs.
- Real PSTN (`Exotel`/`Plivo`/`Twilio`) requires Indian business KYC (1–3 days), TRAI compliance, and paid per-minute balances.
- Turn-based HTTP/SSE audio (`MediaRecorder` → `Saaras` → `Prism` → `105B` → `Bulbul`) works reliably on **every laptop & mobile browser**, costs **₹0**, and still executes **100% live Sarvam audio**. Both sit behind `CallChannelAdapter`, making future PSTN / Sarvam `Voice Agents` telephony a clean plug-in.

---

## 3. Do We Actually Need Extra Infrastructure? (Pragmatic Audit)

| Component | Needed in V1? | Rationale |
| :--- | :---: | :--- |
| Separate Backend Server | **No** | Next.js Route Handlers cleanly serve REST + SSE |
| Dedicated Database | **Yes (lightweight)** | Persist tasks, intersecting links, memory cards, firewall audits & learned policy weights across reloads |
| Auth Provider (Clerk/NextAuth) | **No (adapter ready)** | Hackathon guidelines require zero login wall; anonymous signed cookie session + `user_id` column ready for future OAuth |
| Background Workers / Queue | **No** | All V1 operations complete interactively in seconds; reminder checks run on session load (upgrade to Vercel Cron / Inngest in P2) |
| Redis / Caching Layer | **No** | DB-backed session state & lightweight in-memory rate limit suffice for hackathon scale |
| Persistent File Blob Storage | **No** | Stream uploads straight to `Document AI`, keep extracted JSON only (safer for sensitive Indian docs + ₹0!) |
| Vector DB (Pinecone/Qdrant) | **No** | A user's task graph & memory cards easily fit in relational SQL + `Sarvam 105B`'s 128K context window |
| Heavy Observability Stack | **No** | Structured redacted console logs + DB `firewall_events` / `feedback_events` audit tables are cleaner and inspectable in-app |

---

## 4. Alternatives Considered & Trade-Offs

| Decision | Chosen | Alternative Considered | Trade-Off Accepted |
| :--- | :--- | :--- | :--- |
| Backend | Next.js Route Handlers | FastAPI (Python) | Give up official `sarvamai` Python SDK, gain 2x solo velocity & zero cold starts |
| Database | Drizzle + LibSQL/Turso | Supabase Postgres | Less built-in auth/storage bundle, gain offline zero-Docker local dev & instant serverless compatibility |
| Adaptive Engine | Contextual Feedback Policy (EMA/Bandit weights) | Fine-tuned LLM / Deep RL | No model-weight updates, gain real, instant, explainable, auditable online adaptation in 100ms |
| Voice Pipe | Browser `MediaRecorder` + REST/SSE | WebRTC / Twilio PSTN | Slight turn-taking pause vs. duplex phone audio, gain 100% browser reliability & ₹0 telecom risk |

---

## 5. Estimated Infrastructure Costs (Hackathon V1)

| Service | Tier | Cost |
| :--- | :--- | :--- |
| Vercel Hosting | Hobby Free | ₹0 |
| Turso (LibSQL) | Starter Free (500 DBs, 9GB) | ₹0 |
| GitHub Repo + Actions | Free | ₹0 |
| Sarvam AI APIs | Hackathon Credits (1,000 credits) | ₹0 (within grant) |
| **Total Expected V1 Cost** | | **₹0** |
