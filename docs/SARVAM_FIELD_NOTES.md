# Sarvam AI — Engineering Field Notes (11 / 11 Products)

Real, specific feedback gathered while building and deploying **KalNahi** (`https://kalnahi.vercel.app/`) across all 11 Sarvam AI products during the Year-End Hackathon (Dec 25–29, 2026). Intended both for open-source builders and as constructive product feedback for the Sarvam team.

---

## What Worked Exceptionally Well

1. **`Sarvam Prism` (`/v2/systemone`) — Standout Developer Experience**
   - Single forward pass, zero output tokens, normalized probabilities summing to `1.0` across `noul`, `choice`, and `score` questions.
   - Fast enough to gate **both before and after** `sarvam-105b-conversations` on every live call turn without hurting UX (`0/141` OTP leaks and `0/89` phone-takeover leaks when paired with deterministic cross-script floors).
2. **`Bulbul v4-flash` Streaming (`/text-to-speech/stream`)**
   - Switching from buffered base64 WAV to streaming audio (`words first, voice second`) cut perceived latency dramatically — words show in ~0.3–0.5 s while speech begins ~1 s behind.
   - Exposing `pace` (`0.5–2.0`) made our live adaptive clarity flow (`0.98× → 0.90×`) immediately audible.
3. **`Dictate` (`/v2/dictate`) + `Saaras v4` (`/speech-to-text`, `mode=codemix`) Pairing**
   - Separating roles worked great: `Dictate` strips Hinglish fillers and false starts for clean task planning, while `Saaras v4` stays verbatim inside live calls so `Prism` never misses a sneaky phrase.
4. **`Token Factory` (`gemma4` / `glm5.3-flash`)**
   - Reusing the exact same `/v2/chat/completions` schema made adding an independent 2nd-opinion bill auditor effortless.
5. **`Content Studio` (Instant Voice Cloning)**
   - Consent-line recording produced natural cross-language notes; verifying spoken amounts afterwards with `Saaras` caught subtle edge cases (`113/116` whole notes clean during testing).

---

## Friction & Concrete Improvement Suggestions

1. **Voice Agents (`indus.sarvam.ai/samvaad` vs `apps.sarvam.ai` docs)**
   - The newer `indus.sarvam.ai/samvaad` URL (`/samvaad/build/update-agent/...`) omits `org_id` and `workspace_id`, whereas the REST docs and setup flow require both alongside `app_id` and `X-API-Key`. Surfacing `org_id`, `workspace_id`, and `app_id` together in one **API Integration** drawer inside the agent editor would save developers significant hunting time.
   - The Settings page in the newer Indus UI currently ends at `Max call length` — the documented **`Protect sensitive info` (under Advanced)** toggle was not visible there. Aligning the UI label/location with docs would help privacy-sensitive apps.
   - Voice Agents currently has no **zero-retention** option under Data policy overrides (only timed retention). Offering an opt-out/no-recording mode for sensitive consumer/healthcare/elder-care apps would unlock much broader adoption.
2. **Document AI (`/doc-ai/v1/job/parse`)**
   - Async polling works cleanly, though short 1-page bills/screenshots take several seconds (`~3–5.6 s` end-to-end in live runs). A single synchronous fast-path endpoint for 1-page images/PDFs (with webhook/async kept for multi-page docs) would make interactive uploads noticeably snappier.
3. **Structured JSON Reliability on `sarvam-105b`**
   - When rewriting drafts containing `[square brackets]` or long Devanagari/Tamil strings, `105B` occasionally slipped outside strict JSON or echoed the input language. Tighter constrained-output / native JSON-schema enforcement on `/v2/chat/completions` would remove the need for multi-layer retry/repair helpers (`live/answers.ts`).
4. **Live Credits & Hackathon Onboarding**
   - Clearly documenting the exact difference between the `SARVAM_API_KEY` (`api-subscription-key`), the separate Voice Agents key (`X-API-Key`), and the Managed Agents (`Cowork`) auth header on a single quickstart table would prevent early 401/403 confusion.
5. **Variable Chip UX in Voice Agents Instructions**
   - Pasting `@briefing` inserts plain text rather than binding the real input variable chip; showing a subtle warning when plain `@varName` matches an existing variable (before commit) would prevent silent runtime empty-variable bugs.
