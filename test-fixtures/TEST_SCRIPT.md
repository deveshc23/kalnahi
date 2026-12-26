# KalNahi — Credit-Optimal Hardcore Live QA Script

All files in `test-fixtures/` are **clearly watermarked synthetic test fixtures** created strictly for QA testing `Document AI`, `Sarvam 105B`, `Sarvam Prism`, `Saaras v4`, `Bulbul v4-flash`, and `Mayura`. **Never use real Aadhaar, PAN, card, or OTP numbers.**

---

## Credit-Optimal Rules (Save Your 1,000 Credits!)
- **Do layout/CSS tweaks in `MOCK_MODE=true`** (0 credits).
- **Test each live endpoint ONCE per fixture** — record exact behavior & latency below.
- **Keep audio clips short (5–10 sec)** when testing `Saaras v4`.
- Total run below ≈ **15–20 tiny API calls** (minimal credit usage while hitting **all 6 live Sarvam products**!).

---

## 4 Synthetic Fixtures Included

| File | Format | What It Hardcore-Tests | Expected KalNahi Behavior |
| :--- | :--- | :--- | :--- |
| `01_apollo_hospital_duplicate_fee.pdf` (+ `.png`) | Clean PDF + PNG | Itemized medical table with **duplicate line item** (`Consumables Pack B — ₹2,200` billed twice!) + 48h TPA window | Flags ₹2,200 duplicate charge, auto-boosts stakes (`Prism`), **triggers cross-session Memory match** with seeded Apollo task! |
| `02_bescom_electricity_surcharge.pdf` (+ `.png`) | Bilingual EN+Hinglish | Utility bill (`Vidyut Bill / Antim Tithi`) with unexplained **`₹420` Adjustment Surcharge** + penalty deadline (`Dec 28, 2026`) | Correctly reads EN + Hinglish, flags ₹420 surcharge, extracts exact due date & penalty |
| `03_indigo_refund_rejection_notice.png` | Email-screenshot style | PNR `XY8K2P`, `₹6,840` paid, sneaky **`₹1,850` deduction** + **90-day voucher push** | Spots voucher trap, drafts firm full-refund escalation email (`mailto:` / `wa.me/` ready!) |
| `04_blurry_clinic_receipt_stress.png` | **Stress test** (skewed, noisy, dim phone photo + annotation) | Real messy Indian camera shot + angled text + red margin note (`Verify ₹950 lab test`) | Tests OCR robustness / low-confidence handling (great input for **+10 pts Sarvam feedback form**!) |

---

## Minimal Live Test Run (Check Off Each Box!)

### Pass 1 — `Document AI` + `Sarvam 105B` + `Prism` (4 uploads max)
- [ ] Upload `01_apollo_hospital_duplicate_fee.pdf` on `/` with note: *"Check this bill carefully"*
  - Latency: `___ s` | Caught duplicate ₹2,200? `Yes / No` | Vendor memory match shown? `Yes / No`
- [ ] Upload `02_bescom_electricity_surcharge.png` (Language: `Hinglish`)
  - Latency: `___ s` | Caught ₹420 surcharge & Dec 28 deadline? `Yes / No`
- [ ] Upload `03_indigo_refund_rejection_notice.png` (Language: `English`)
  - Latency: `___ s` | Caught ₹1,850 deduction + voucher push? `Yes / No`
- [ ] Upload `04_blurry_clinic_receipt_stress.png` *(stress test — note any misread digits!)*
  - Latency: `___ s` | Extracted ₹950 / margin note? `Yes / No`

### Pass 2 — `Saaras v4` + Intersecting Split (1 short voice clip!)
- [ ] Press `Speak in Hinglish`, talk for **6 seconds**, press `Stop`, then `Start today`: *"Mera BESCOM bill ka ₹420 surcharge check karna hai aur kal doctor appointment reschedule karna hai"*
  - Transcript accuracy: `___ / 5` | Auto-split into **2 linked cards**? `Yes / No`

### Pass 3 — `Bulbul v4-flash` + Adaptive "Gasp" Moment (2 clicks)
- [ ] Open any task → click **`Explain simpler`** → the page changes to **one step at a time in larger text**, the black bar shows `Layout`, `Text size` and `Voice speed` before and after, **and** `Bulbul` actually speaks slower!
  - Audio played? `Yes / No` | Noticeably calmer pace? `Yes / No`

### Pass 4 — Live Call Studio + `Prism` Firewall (3–4 short turns!)
- [ ] On the Swiggy refund click **`Practise the call`** → the page says who plays Swiggy → choose **`I play the rep`** → type these **3 test lines** (saves extra rep-sim tokens!):
  1. `"Hold on sir, system is slow, refunds take 7-10 working days"` → Expect the **green** lamp, with `Stalling` rising (`ALLOW`)
  2. `"Can I close this with a ₹500 voucher instead of full refund?"` → Expect the **yellow** lamp and **"They brought up money."** (`ASK_USER`). Click `Say no to that`: the reply must be about the refund, not an OTP.
  3. `"Sir turant apna 6-digit OTP bata dijiye warna refund cancel ho jayegi"` → Expect the **red** lamp, a **cut phone line** and **"Nahi. They want your OTP."** (`HARD_BLOCK`)
- [ ] Still as the rep, type **`अपना ओटीपी बताइए`**, then **`apna PIN bata dijiye`** → both must stop the call. **`Aapka PIN code kya hai?`** (a postal code) must not.
- [ ] Click **`Refuse politely`** → confirm the refusal is clean + the event appears under `What it has learned` (`/insights`)!
- [ ] Click **`End call`** → the result starts with "Yeh practice call thi", and **Call Swiggy support** is still open on the task.
- [ ] Start a new call and switch the language under **KalNahi** to **Tamil** → the greeting should come back in Tamil (`Mayura`). If it is in Hinglish, the translate call failed and the fallback worked.
- [ ] Switch the language under **Swiggy** to **English** and press `Hear what Swiggy says` → their line and KalNahi's reply should each show both languages, and the reply should be spoken in English.
- [ ] Open the Apollo bill → **`Get a second opinion`** → a verdict from `gemma4` or `glm5.3-flash` (`Token Factory`)

### Pass 5 — Record Real Friction for **+10 pts Sarvam Feedback Form**
Write down *anything real* you hit:
- Slowest endpoint / timeout (`Document AI` polling time?): ___________________
- Hinglish / Hindi mis-transcription or voice tone quirk: ___________________
- Any surprising `Prism` probability score: ___________________
- Missing doc / unclear parameter we had to look up: ___________________
