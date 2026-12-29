# KalNahi (कल नहीं) — Judge Submission Summary

- **Track:** Sarvam Year-End Hackathon — *Resolution 05: Stop Procrastinating*
- **Live App:** [`https://kalnahi.vercel.app/`](https://kalnahi.vercel.app/)
- **Public Repo:** [`https://github.com/deveshc23/kalnahi`](https://github.com/deveshc23/kalnahi)
- **Health Check:** `GET https://kalnahi.vercel.app/api/health` → `ok: true`, `mockMode: false`, `companion: true`, `liveKeyConfigured: true`, `dbReady: true`

---

## One-Sentence Pitch
> **Not tomorrow. Today.** KalNahi reads the paperwork, writes the message, finds who to send it to, stays on the line while you finish the step, and practises the call with you across **10 Indian languages** — using all **11/11 Sarvam AI products** — and never gives out your OTP.

## Measured Proof (Verified on Live Stack)
| Check | Result |
| :--- | :--- |
| OTP requests getting through (12 languages, incl. 86 *"no OTP needed"* tricks) | **`0 / 141`** |
| Phone-takeover / AnyDesk / call-forwarding tricks slipping past | **`0 / 89`** |
| Honest lines wrongly stopped (incl. 106 *"without OTP"*) | **`0 / 195`** |
| Live Voice Agent false claims (*"I sent it"*) across HI / Hinglish / TA / EN | **`0 / 10`** |
| First words shown (typed note / bill / practice call turn) | **`0.5 s` / `3.0 s` / `0.3 s`** |
| Full response (typed note / bill / call reply) | **`1.7 s` / `5.6 s` / `0.6–0.8 s`** |
| Cost per typical task (Sarvam list prices) | **`~₹3`** *(live voice ₹3.50/min, capped daily)* |

## Why Every One of the 11 Sarvam Products Earns Its Place
1. **Sarvam 105B** — task decomposition, drafts, call negotiation & two-way bilingual call relay
2. **Sarvam Prism** — zero-output-token calibrated risk firewall (`OTP` / `AnyDesk` / voucher / *"sent it"* check)
3. **Dictate** — filler-stripped voice rant intake with Indian vendor vocabulary
4. **Saaras v4** — verbatim call transcription + verifying amounts in cloned voice notes
5. **Bulbul v4-flash** — adaptive-pace streaming voice recaps & live call audio
6. **Mayura v1** — fixed refusals & greetings translated consistently across 10 Indian languages
7. **Document AI** — in-memory OCR of bills/notices/discharge PDFs (zero raw files kept)
8. **Token Factory** (`gemma4` / `glm5.3-flash`) — independent 2nd-opinion bill auditor
9. **Cowork** (Managed Agents) — finds real company complaint/booking pages
10. **Content Studio** (instant voice clone) — voice notes in *their* language, *your* voice (nothing stored)
11. **Voice Agents** — live *"Do it with me"* WebSocket companion with barge-in

## Quick Try-It Flow for Judges (Zero Login)
1. Open `https://kalnahi.vercel.app/` (3 clearly marked **Sample** tasks load instantly).
2. Open the **Swiggy refund** → press **Practise the call** → press **Hear what Swiggy says** 3 times (Safe → ₹500 voucher confirm → OTP hard-block cutting the red line!).
3. Open the **Apollo hospital bill** → click **Explain simpler** (watch Layout, Text size & `Bulbul` speed adapt live!) → check **Second opinion** (`gemma4` Token Factory) & **Do it with me** (live `Voice Agents` companion!).
4. Open **What it has learned** (`/insights`) to audit every `Prism` decision & preference update.

*Sign-off:* **Kal nahi. OTP bhi nahi.**
