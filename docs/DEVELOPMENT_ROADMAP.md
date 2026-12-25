# KalNahi — Development Roadmap & Quality Plan

> **Timeline:** 5 Days (Dec 25 – Dec 30, 2026) — Solo Developer Sprint
> **Streak Strategy:** Commit clean, meaningful progress **every single day (Dec 25, 26, 27, 28, 29)** to lock in **15/15 Build Streak points**!

---

## 1. Milestone Plan

### Milestone 1 — Foundation, Docs & Repo Setup *(Day 1: Dec 25)*
- **Objective:** Finalize architecture docs, initialize Next.js + TypeScript + Tailwind + Drizzle SQLite foundation, signed guest session cookie, `.env.example`, and first GitHub push.
- **Included:** `docs/*.md`, `package.json`, `tsconfig.json`, `src/db/schema.ts`, `src/lib/env.ts`, `src/lib/session.ts`, `src/lib/logger.ts`, `/api/health`, empty `README.md`.
- **Dependencies:** User approval of Phases 2–6 docs.
- **Testing:** `npm run typecheck`, `npm run lint`, DB migration runs cleanly offline.
- **Definition of Done:** Public GitHub repo live, Day 1 commit pushed, app boots with `MOCK_MODE=true`. *(Submit "Started" update on leaderboard once ≥1 Sarvam live adapter file exists — or after Milestone 3!)*

### Milestone 2 — Domain Core, Adaptive Policy Engine & Mock Adapters *(Day 1–2: Dec 25–26)*
- **Objective:** Build pure domain logic + complete `MOCK_MODE=true` Sarvam adapter suite before UI polish so everything works end-to-end deterministically.
- **Included:** `src/domain/policyEngine.ts`, `src/domain/firewall.ts`, `src/domain/redactor.ts`, `src/services/sarvam/*` (interfaces + rich mock adapters for `105B`, `Prism`, `Document AI`, `Saaras`, `Bulbul`, `Mayura`), `src/db/repositories/*`, idempotent `src/db/seed.ts` (3 realistic Indian scenarios).
- **Testing:** **Vitest unit suite** covering: EMA/bandit weight clamping, threshold shifts on repeated feedback, `Prism` `ALLOW/ASK_USER/HARD_BLOCK` decisions, PII redaction, and mock adapter contracts.
- **Definition of Done:** `npm test` green; all 3 demo scenarios seeded cleanly in local SQLite.

### Milestone 3 — Core API Routes & Workspace UI *(Day 2: Dec 26)*
- **Objective:** Deliver the calm, fintech-grade unified workspace (`/`), Omni-Intake (text + file drop + voice mic), and Task Execution Workbench (`/tasks/[id]`) with intersecting task links, drafts, memory cards & adaptive UI CSS variables.
- **Included:** `/api/workspace`, `/api/intake`, `/api/tasks/[id]`, `/api/drafts/[id]`, `/api/tasks/[id]/speak`, `/api/feedback`, `/api/insights`, `src/components/intake/*`, `src/components/tasks/*`, `src/components/adaptive/*`.
- **Testing:** Manual desktop + mobile (`375px`) verification; API route validation tests (bad MIME, >10 MB, invalid JSON, missing task ID).
- **Definition of Done:** Judge opens `/` → clicks a scenario OR enters a compound Hinglish task → sees intersecting linked tasks, decoded document facts, draft, spoken recap, and real UI adaptation after clicking *"Explain simpler"*.

### Milestone 4 — Live Voice Call Studio & `Sarvam Prism` Safety Firewall *(Day 3: Dec 27)*
- **Objective:** Ship the **showstopper** `/tasks/[id]/call` experience — live turn-by-turn audio call, AI Support Rep Simulator (with realistic Hinglish retention stall + OTP trap!), real-time `Prism` probability HUD, hard-block modal, and `BLOCK_AND_DEFLECT` flow.
- **Included:** `/api/calls`, `/api/calls/[id]/turn`, `/api/calls/[id]/firewall/[eventId]/resolve`, `/api/calls/[id]/end`, `useLiveCall` hook, `PrismFirewallHud`, `CallTranscript`, `ApprovalModal`, `/insights` audit page.
- **Testing:** Full end-to-end walkthrough of refund call with OTP trap + mic-denied fallback + memory card update + audit log persistence.
- **Definition of Done:** Live simulated call plays cleanly in browser, catches OTP trap with dramatic red **HARD_BLOCK**, deflects politely after user tap, and writes full audit trail. *(Post Social Post #1 on X/LinkedIn!)*

### Milestone 5 — Live Sarvam API Adapters & Credit-Safe Switching *(Day 4: Dec 28)*
- **Objective:** Wire real `SARVAM_API_KEY` REST clients behind the exact same typed interfaces (verifying exact endpoints/payloads against `docs.sarvam.ai` before writing each client!).
- **Included:** `src/services/sarvam/live/*` (`sarvam105b`, `prism`, `documentAi`, `speech`, `translate`), strict timeouts, retries, rate limiting, and graceful fallback banner if credits hit `0.00` or upstream errors.
- **Testing:** Live smoke test with real Hinglish voice note, real sample bill image, real `Prism` risk check, and real `Bulbul` audio synthesis — logging exact latency & verifying zero secret leakage in browser bundle.
- **Definition of Done:** `MOCK_MODE=false` works smoothly end-to-end against real Sarvam APIs on Vercel preview! *(Submit leaderboard "Building" update!)*

### Milestone 6 — Security, Quality Hardening, Polish & Submission *(Day 5: Dec 29–30)*
- **Objective:** Production polish, OWASP sanity check, README with crisp setup + architecture visuals, deployed Vercel + Turso production link, demo video, social post #2, product feedback form (+10 pts), and final submission.
- **Included:** `next build` clean pass, `tsc --noEmit`, Vitest suite + smoke E2E, responsive pass (`375px` / `768px` / `1440px`), accessible keyboard/contrast audit, `README.md` with architecture diagram + `MOCK_MODE` quickstart, demo video (2 min max, goosebumps first 15s!).
- **Definition of Done:** Live URL works with zero console errors, repo has 5-day commit streak, all 30 Sarvam product points + 20 share points + 10 feedback points + 25 shipped points unlocked!

---

## 2. Proposed Repository Structure (Phase 6 Blueprint)

```text
kalnahi/
├── docs/                           # Living product, architecture & ADR docs
├── public/                         # Static icons / subtle audio cue
├── src/
│   ├── app/
│   │   ├── layout.tsx              # Calm typography, adaptive CSS variables
│   │   ├── page.tsx                # Unified Workspace + Omni-Intake
│   │   ├── tasks/[id]/
│   │   │   ├── page.tsx            # Task Workbench + Memory Card + Adaptation Trace
│   │   │   └── call/page.tsx       # Live Voice Call Studio + Prism Firewall HUD
│   │   ├── insights/page.tsx       # Adaptation Policy Trace + Firewall Audit Log
│   │   └── api/                    # Route Handlers (strictly thin HTTP boundary)
│   ├── components/
│   │   ├── ui/                     # Reusable primitives (shadcn-style)
│   │   ├── intake/                 # Text/voice/file omni-composer
│   │   ├── tasks/                  # Task graph cards, steps, drafts, memory card
│   │   ├── call/                   # Audio recorder, transcript, Prism HUD, modal
│   │   └── adaptive/               # Adaptation Trace pill & diff viewer
│   ├── domain/                     # Pure, testable business logic (zero HTTP!)
│   │   ├── policyEngine.ts         # Contextual feedback weights & UI policy mapping
│   │   ├── firewall.ts             # Risk threshold rules + deterministic PII pre-screen
│   │   ├── taskGraph.ts            # Intersecting task link & status rollups
│   │   └── redactor.ts             # Safe log/PII masking
│   ├── services/
│   │   ├── sarvam/
│   │   │   ├── types.ts            # Shared adapter interfaces & Zod schemas
│   │   │   ├── index.ts            # Single MOCK_MODE adapter factory
│   │   │   ├── mock/               # Realistic EN/HI/MR/TA fixtures + OTP trap
│   │   │   └── live/               # Real Sarvam REST clients (server-only)
│   │   ├── channel/                # CallChannelAdapter (browser now, PSTN future)
│   │   └── storage/                # StorageAdapter (memory-only now, S3/R2 future)
│   ├── db/
│   │   ├── index.ts                # Drizzle client (local SQLite / Turso LibSQL)
│   │   ├── schema.ts               # Normalized 12-table schema
│   │   ├── seed.ts                 # Idempotent 3-scenario realistic demo seed
│   │   └── repositories/           # Isolated SQL queries
│   ├── hooks/                      # Client hooks (useLiveCall, useIntake, etc.)
│   └── lib/                        # env.ts, session.ts (HMAC cookie), rateLimit.ts, logger.ts
├── tests/                          # Vitest unit & integration tests
├── .env.example                    # Safe template (never commit .env.local!)
├── drizzle.config.ts
└── README.md
```

---

## 3. Quality Engineering Standards

- **Zero mock leakage:** No `if (mock)` scattered across UI or route handlers — only `src/services/sarvam/index.ts`.
- **Every feature verified live:** Typecheck + unit tests + real browser click-through before marking done.
- **No silent errors:** Explicit typed error codes, inline retries, and friendly mic/API/file fallbacks.
- **Security checklist before deploy:** Verify zero `SARVAM_API_KEY` hits in `grep` across `.next/static/`, verify HttpOnly cookie flags, verify upload magic-byte rejection, verify `DELETE /api/session` wipes all rows.
