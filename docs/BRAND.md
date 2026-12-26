# KalNahi brand guide

<img src="../public/brand/kalnahi-board.svg" alt="KalNahi" width="360" />

Use this for the app, the README, slides and the project video. If something isn't covered, ask: *does the line do the work, and does the colour mean something?*

---

## 1. The idea: one line

When you write Hindi by hand, the letters come first. The line across the top, the **shirorekha**, comes last, and it is what finishes the word.

KalNahi has one brand element, and it is that line. It does four jobs:

| Job | In the logo | In the product |
| :-- | :-- | :-- |
| **It finishes** | Drawn last over आज (today) | Drawn across the top of a task as steps get done. Full line, finished task. |
| **It crosses out** | Drops off कल (tomorrow) and strikes it out | Runs through finished steps, old settings, and the sentence that asked for your OTP |
| **It connects** | | Linked tasks hang from one unbroken line. On a call it is the phone line. |
| **It stops** | | When Prism blocks, the phone line is cut until you decide |

The mark is a rebus. कल crossed out reads as the name itself: *kal nahi*.

## 2. Words

| Use | Line |
| :-- | :-- |
| Promise | **Not tomorrow. Today.** |
| Sign-off, for the end of a video or a post | **Kal nahi. OTP bhi nahi.** |
| One sentence | KalNahi reads the paperwork, writes the message and makes the call. It never gives out your OTP. |

Write **KalNahi**, one word with a capital K and N. In Hindi, कल नहीं.

## 3. Logo

Files are in `public/brand/`. Letters are outlines, so no font is needed.

| File | Use |
| :-- | :-- |
| `kalnahi-lockup.svg`, `kalnahi-lockup-white.svg` | First choice, on light and on dark |
| `kalnahi-board.svg` | Posters, thumbnails, the README |
| `kalnahi-mark.svg`, `-white`, `-mono` | When the name is already nearby. `mono` takes the text colour. |
| `kalnahi-icon.svg`, `-square` | App icon and avatar |
| `tomorrow/*.svg` | "Tomorrow" struck out in 11 languages. The parts have ids (`letters`, `topline`, `gap`, `strike`) so they can be animated. |
| `png/` | Exports, plus 1920×1080 title and end cards |

- Keep clear space around it equal to the thickness of the top line, twice over.
- Smallest size: 72 px wide for the mark, 16 px for the icon.
- The strike is always red, always tilted 5°, and always has its gap. The gap is what keeps it visible to people who don't see red.
- Don't straighten the strike, recolour it, or put the mark on a photo.

In the app header the logo hangs from the page's own top edge, so the two lines become one.

## 4. Colour

Black on yellow comes from Indian station name boards, where one sign speaks three scripts. Green, yellow and red are the signals beside the track, and they match what Prism decides: allow, ask, block.

**Colour always means something. It is never decoration.**

| Name | Hex | Means | Contrast |
| :-- | :-- | :-- | :-- |
| Board | `#FFD21E` | **Your move.** Say something, decide something, do the next step. | 14.5 with ink |
| Stop | `#C8102E` | **Nahi.** Refused, struck out, stopped. | 5.9 with white, 4.1 on board |
| Go | `#0B7A43` | Safe to continue | 5.4 with white |
| Ink | `#000000` | KalNahi's own work, and lines that are finished | |
| Paper / Wash | `#FFFFFF` / `#F3F3EF` | Background and quiet surfaces | |
| Ink 2 / Ink 3 | `#45443E` / `#66655D` | Secondary text | 8.8 / 5.3 on wash |

On black, use the lit versions: stop `#FF5468`, go `#3DDC84`.

Two rules follow from this. If a screen has two yellow areas, one of them isn't really the next move. And red appears only when something is refused, so a blocked OTP is the loudest thing in the product.

All tokens live at the top of `src/app/globals.css`.

## 5. Type

**Anek**, by Ek Type in Mumbai (SIL Open Font License). One family drawn for every script KalNahi speaks: Devanagari, Bengali, Tamil, Telugu, Gujarati, Kannada, Malayalam, Gurmukhi, Odia and Latin. *Anek* means "many".

- Headlines are weight 750 to 800, body text is 450 and buttons are 600.
- Body text starts at 18 px and nothing goes below 15 px. Many users are over 60.
- **The width adapts.** Letters are 88% wide for people who like things short, 96% by default, and 104% when someone asks for simpler.
- Files are in `public/fonts/`. A page downloads only the scripts it shows, usually one 88 KB file.

## 6. Voice

Plain, warm and brief. KalNahi talks like a capable friend who does the paperwork.

| Say | Not |
| :-- | :-- |
| They want your OTP. | Sensitive data request detected |
| Step 2 of 3 | Atomic granularity |
| Start today | Build my action plan |
| Put it off a day | Snooze |
| KalNahi has said nothing. | Outgoing response frozen |

- Say what happened, then what to do next.
- "Nahi" is KalNahi's word for refusing. Save it for that.
- In the demo simulation, say what is scripted. Never claim something was read or heard when it wasn't.

## 7. Motion

Lines move and everything else stays still.

| Moment | What happens | Time | Easing |
| :-- | :-- | :-- | :-- |
| **Strike** | The red line leaves the top of कल, falls and tilts to 5° | 520 ms | `cubic-bezier(.5, 0, .2, 1.25)`, a small overshoot |
| **Finish** | आज is written left to right, then its top line is drawn | 380 + 420 ms | `cubic-bezier(.65, 0, .15, 1)` |
| **Cross out** | A line runs through text, row by row | 420 ms | same |
| **Progress** | The top line grows to its new length | 700 ms | same |
| **Talk** | The phone line becomes a wave | 900 ms loop | ease in and out |
| **Cut** | The phone line breaks and turns red | Instant. Don't soften it. | |

The full logo animation takes 1.6 s: hold 0.38 s, strike, then finish. With reduced motion switched on, show the last frame.

---

## 8. The video

The hackathon limit is two minutes, and the first 15 seconds have to land.

| Time | Picture | Sound |
| :-- | :-- | :-- |
| 0:00 | Yellow. One question at a time in black: *Refund? Bijli ka bill? Doctor?* Each is answered by a heavier **कल**. | Tired voice: "Kal… kal kar lenge…" |
| 0:10 | One huge **कल** fills the frame. Hold in silence. The line drops and strikes it. | One hard, dry pen stroke |
| 0:12 | **आज** is written and its line is drawn. Cut to the logo. | "Kal nahi. Aaj." |
| 0:18 | Home screen. A voice note becomes two tasks **on one line**. | The real voice note |
| 0:35 | The Apollo bill. ₹2,200 is charged twice, and the message is already written. | Short narration |
| 0:48 | The call. ₹500 voucher offer, **yellow**. "Say no to that." | Both voices on the line |
| 1:02 | "6-digit OTP bata dijiye." The line is **cut**, the sentence is struck out, the screen says **Nahi. They want your OTP.** | Everything stops for a full second |
| 1:12 | "Nahi. OTP, PIN ya card number call par nahi milega." A ticket number arrives. | KalNahi's voice, calm |
| 1:22 | *Explain simpler.* The page changes to one step in large type. | The same recap, slower |
| 1:35 | "Tomorrow" struck out in 11 languages, about 0.4 s each. | A pen stroke on every cut |
| 1:42 | What each Sarvam product does, one line at a time | Music returns |
| 1:52 | End card: **Kal nahi. OTP bhi nahi.** | |

**Recording notes**
- Record the app at 1920×1080. The call page fits one screen at that size.
- Calls are practice: an AI plays the company. Keep the line that says so in the shot.
- Simulation mode gives the same call every time: safe, money question, OTP request, ticket number. If you record in simulation, say so on screen or in the description.
- Keep text inside the middle 90% of the frame. For vertical video, stack कल above आज.
- Three sounds are enough: a pen stroke, a phone line hum, and silence.
