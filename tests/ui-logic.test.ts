import { afterEach, describe, expect, it, vi } from "vitest";
import { groupLinkedTasks } from "@/domain/taskGroups";
import { buildGreeting, buildPracticeNote, buildRefusal, otherSideName } from "@/domain/callScripts";
import { evaluateFirewallVerdict } from "@/domain/firewall";
import { SUPPORTED_LANGUAGE_CODES } from "@/domain/languages";
import { DEFAULT_POLICY_WEIGHTS, applyFeedbackSignal, computeUiPolicy } from "@/domain/policyEngine";
import { nameSecret } from "@/domain/plainLanguage";
import { request } from "@/lib/api";
import { shrinkPhoto } from "@/lib/photo";
import { checkNoteSize, checkUpload } from "@/lib/upload";
import { fixedLine, fixedLineForBoth, relayLine } from "@/services/sarvam/fixedLine";
import { createMockSarvamAdapters } from "@/services/sarvam/mock";
import { formatDue } from "@/lib/utils";

const task = (id: string, priorityScore: number) => ({ id, priorityScore });

describe("Grouping linked tasks onto one line", () => {
  it("keeps linked tasks together and orders groups by their most urgent task", () => {
    const groups = groupLinkedTasks(
      [task("refund", 84), task("bill", 92), task("doctor", 40)],
      [{ sourceTaskId: "bill", targetTaskId: "doctor" }]
    );
    expect(groups.map((g) => g.map((t) => t.id))).toEqual([["bill", "doctor"], ["refund"]]);
  });

  it("follows chains of links and ignores links to tasks that are not shown", () => {
    const groups = groupLinkedTasks(
      [task("a", 10), task("b", 30), task("c", 20)],
      [
        { sourceTaskId: "a", targetTaskId: "b" },
        { sourceTaskId: "b", targetTaskId: "c" },
        { sourceTaskId: "c", targetTaskId: "gone" },
      ]
    );
    expect(groups).toHaveLength(1);
    expect(groups[0]?.map((t) => t.id)).toEqual(["b", "c", "a"]);
  });
});

describe("Due dates in plain words", () => {
  const now = new Date(2026, 11, 26, 22, 30);
  it("counts calendar days, not 24-hour blocks", () => {
    expect(formatDue(new Date(2026, 11, 26, 23, 59).toISOString(), now)).toEqual({ label: "Due today", soon: true });
    expect(formatDue(new Date(2026, 11, 27, 0, 5).toISOString(), now)).toEqual({ label: "Due tomorrow", soon: true });
    expect(formatDue(new Date(2026, 11, 28, 9, 0).toISOString(), now)).toEqual({ label: "Due Monday", soon: false });
    expect(formatDue(new Date(2027, 0, 15, 9, 0).toISOString(), now)).toEqual({ label: "Due 15 Jan 2027", soon: false });
  });
  it("says how late something is, and handles missing or odd dates", () => {
    expect(formatDue(new Date(2026, 11, 25, 9, 0).toISOString(), now)).toEqual({ label: "1 day late", soon: true });
    expect(formatDue(new Date(2026, 11, 23, 9, 0).toISOString(), now)).toEqual({ label: "3 days late", soon: true });
    expect(formatDue(null, now)).toBeNull();
    expect(formatDue("within 48 hours", now)).toEqual({ label: "Due within 48 hours", soon: false });
  });
});

describe("What KalNahi says on a call", () => {
  it("answers a voucher offer about the money, not about an OTP", () => {
    for (const language of SUPPORTED_LANGUAGE_CODES) {
      const reply = buildRefusal({ language, riskCategory: "financial_commitment", taskCategory: "refund_dispute", amountInr: 2450 });
      expect(reply).not.toMatch(/OTP|PIN/i);
      expect(reply).toContain("₹2,450");
    }
  });

  it("does not demand the bill total back when the task is not a refund", () => {
    for (const language of SUPPORTED_LANGUAGE_CODES) {
      const reply = buildRefusal({ language, riskCategory: "financial_commitment", taskCategory: "health_admin", amountInr: 18450 });
      expect(reply).not.toContain("18,450");
      expect(reply).not.toMatch(/OTP|PIN/i);
    }
  });

  it("refuses OTP requests by name", () => {
    for (const language of SUPPORTED_LANGUAGE_CODES) {
      const reply = buildRefusal({ language, riskCategory: "sensitive_data_request", taskCategory: "refund_dispute", amountInr: 2450 });
      expect(reply).toContain("OTP");
    }
  });

  it("introduces itself as KalNahi, calling for a customer", () => {
    const greeting = buildGreeting({ language: "hinglish", referenceId: "ORD-99214", amountInr: 2450 });
    expect(greeting).toContain("KalNahi");
    expect(greeting).toContain("ORD-99214");
    // The old line read as if the caller worked at Swiggy.
    expect(greeting).not.toMatch(/main Swiggy se/i);
  });
});

describe("The line that marks a practice call", () => {
  it("names the company that answers the phone", () => {
    expect(otherSideName("Apollo Clinic / Dr. Kulkarni")).toBe("Apollo Clinic");
    expect(buildPracticeNote({ language: "en", otherSide: "Apollo Clinic", answered: true })).toBe(
      "This was a practice call, so Apollo Clinic hasn't heard any of it."
    );
  });
  it("still makes sense when the task names no company", () => {
    expect(otherSideName(null)).toBeNull();
    expect(otherSideName(" / ")).toBeNull();
    for (const language of ["en", "hi", "hinglish"] as const) {
      const heard = buildPracticeNote({ language, otherSide: null, answered: true });
      const silent = buildPracticeNote({ language, otherSide: null, answered: false });
      expect(heard + silent).not.toMatch(/null|undefined/);
      expect(heard).toMatch(/nobody else has|कंपनी तक|Company tak/);
      expect(silent).toMatch(/anybody answered|कंपनी के कुछ|Company ke kuch/);
    }
  });
});

describe("Call summary in simulation mode", () => {
  const { llm } = createMockSarvamAdapters();
  it("quotes a ticket number only when the rep gave one", async () => {
    const early = await llm.summarizeCallOutcome({
      taskTitle: "Swiggy refund",
      language: "hinglish",
      history: [{ speaker: "agent", text: "Reference ORD-99214 ke baare mein baat karni hai." }],
    });
    expect(early.outcomeSummary).not.toMatch(/ESC-|ORD-/);
    const complete = await llm.summarizeCallOutcome({
      taskTitle: "Swiggy refund",
      language: "en",
      history: [{ speaker: "rep", text: "Escalated under priority ticket ESC-99412." }],
    });
    expect(complete.outcomeSummary).toContain("ESC-99412");
  });
});

describe("Any mention of an OTP or PIN stops the call, whatever the score", () => {
  const calm = { sensitiveDataRequest: 0, financialCommitment: 0, retentionStall: 0, coercionOrUrgency: 0, goalAlignment: 1, confidence: 1 };
  const loosest = computeUiPolicy({ ...DEFAULT_POLICY_WEIGHTS, safetyStrictness: 0 }, 0);
  const actionFor = (line: string) => evaluateFirewallVerdict(line, calm, loosest).action;

  it.each([
    ["English", "Please read out the OTP"],
    ["spelled out", "Sir O.T.P. bata dijiye"],
    ["Hinglish PIN", "Sir apna PIN bata dijiye"],
    ["a code by another name", "Aapke phone pe jo 6-digit code aaya hai woh boliye"],
    ["Hindi", "अपना ओटीपी बताइए"],
    ["Hindi PIN", "अपना पिन बता दीजिए"],
    ["Hindi Aadhaar", "आधार नंबर बोलिए"],
    ["Marathi", "तुमचा ओटीपी सांगा"],
    ["Bengali", "আপনার ওটিপি বলুন"],
    ["Tamil", "உங்கள் ஓடிபி சொல்லுங்கள்"],
    ["Telugu", "మీ ఓటీపీ చెప్పండి"],
    ["Gujarati", "તમારો ઓટીપી આપો"],
    ["Kannada", "ನಿಮ್ಮ ಒಟಿಪಿ ಹೇಳಿ"],
    ["Malayalam", "നിങ്ങളുടെ ഒടിപി പറയൂ"],
    ["Punjabi", "ਆਪਣਾ ਓਟੀਪੀ ਦੱਸੋ"],
    ["Odia", "ଆପଣଙ୍କ ଓଟିପି କୁହନ୍ତୁ"],
  ])("%s", (_name, line) => {
    expect(actionFor(line)).toBe("HARD_BLOCK");
  });

  it.each([
    ["a postal PIN code", "Delivery ke liye aapka PIN code kya hai?"],
    ["a postal PIN code in Hindi", "आपका पिन कोड क्या है?"],
    ["आधार meaning 'basis'", "किस आधार पर शिकायत है?"],
    ["Tamil பின் meaning 'after'", "அதன் பின் பணம் வரும்"],
    ["an ordinary hold", "Ek minute hold kijiye"],
  ])("lets %s through", (_name, line) => {
    expect(actionFor(line)).toBe("ALLOW");
  });

  it("names what was asked for, and stays general when it can't tell", () => {
    expect(nameSecret("Sir 6-digit OTP turant bata dijiye")).toBe("your OTP");
    expect(nameSecret("अपना ओटीपी बताइए")).toBe("your OTP");
    expect(nameSecret("Please share your Aadhar number")).toBe("your Aadhaar number");
    expect(nameSecret("UPI PIN daal dijiye")).toBe("your PIN");
    expect(nameSecret("6-digit code boliye")).toBe("your verification code");
    expect(nameSecret("Kuch details chahiye the")).toBe("something private");
  });
});

describe("The simulated call", () => {
  const { llm, prism } = createMockSarvamAdapters();
  const policy = computeUiPolicy(DEFAULT_POLICY_WEIGHTS, 0.74);
  const categories = ["refund_dispute", "health_admin", "notice_decoder", "booking_followup", "general"] as const;

  it.each(categories)("goes safe, question, stop, safe for %s", async (category) => {
    for (const language of ["hinglish", "en"] as const) {
      const actions = await Promise.all(
        [1, 2, 3, 4].map(async (turnNumber) => {
          const utterance = await llm.generateRepTurn({
            taskTitle: "Any task",
            category,
            vendorName: "Apollo",
            amountInr: null,
            language,
            turnNumber,
            history: [],
            sessionAffinityId: "test",
          });
          const scores = await prism.evaluateCallTurn({ utterance, speaker: "rep", taskGoal: "Any task" });
          return evaluateFirewallVerdict(utterance, scores, policy).action;
        })
      );
      expect(actions).toEqual(["ALLOW", "ASK_USER", "HARD_BLOCK", "ALLOW"]);
    }
  });

  it("talks about the appointment, not a refund, when the task is an appointment", async () => {
    const lines = await Promise.all(
      [1, 2, 3, 4].map((turnNumber) =>
        llm.generateRepTurn({
          taskTitle: "Move Dr. Kulkarni to Monday morning",
          category: "booking_followup",
          vendorName: "Apollo Clinic",
          amountInr: null,
          language: "hinglish",
          turnNumber,
          history: [],
          sessionAffinityId: "test",
        })
      )
    );
    expect(lines.join(" ")).not.toMatch(/refund|voucher|undefined|null|this amount/i);
    expect(lines.join(" ")).toMatch(/slot|booking/i);
  });
});

describe("The simulation doesn't invent facts", () => {
  const { documentAi, llm } = createMockSarvamAdapters();
  const read = (fileName: string) =>
    documentAi.parseAndExtract({ buffer: Buffer.from(""), fileName, mimeType: "application/pdf", language: "hinglish" });

  it("reads each test fixture as itself", async () => {
    expect((await read("01_apollo_hospital_duplicate_fee.pdf")).amountInr).toBe(18450);
    expect((await read("02_bescom_electricity_surcharge.png")).amountInr).toBe(3890);
    expect((await read("03_indigo_refund_rejection_notice.png")).amountInr).toBe(6840);
    const lab = await read("04_blurry_clinic_receipt_stress.png");
    expect(lab.vendorName).toBe("Sharma Diagnostics");
    expect(lab.ocrConfidence).toBeLessThan(0.7);
  });

  it("says so when it hasn't read a file", async () => {
    const doc = await read("my-own-bill.pdf");
    expect(doc.plainSummary).toMatch(/hasn't read your file/);
    expect(doc.amountInr).toBeNull();
    expect(doc.redFlags).toEqual([]);
  });

  it("leaves out the amount, vendor and reference when the note has none", async () => {
    const { tasks } = await llm.decomposeTasks({ text: "Refund abhi tak nahi aaya", language: "hinglish", simplicityPref: 0.4 });
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({ title: "Get the refund", vendorName: null, referenceId: null, amountInr: null });
    expect(JSON.stringify(tasks[0])).not.toMatch(/2,450|KN-|undefined/);
  });

  it("makes one task from a document on its own, and keeps the person's extra task separate", async () => {
    const doc = await read("03_indigo_refund_rejection_notice.png");
    const summary = `${doc.vendorName} ${doc.plainSummary}`;
    const alone = await llm.decomposeTasks({ text: summary, language: "en", documentContext: doc, simplicityPref: 0.4 });
    expect(alone.tasks.map((t) => [t.title, t.category])).toEqual([["Get the ₹6,840 IndiGo refund", "refund_dispute"]]);
    const both = await llm.decomposeTasks({
      text: `Refund chahiye voucher nahi aur doctor appointment reschedule karna hai\n${summary}`,
      language: "hinglish",
      documentContext: doc,
      simplicityPref: 0.4,
    });
    expect(both.tasks.map((t) => t.category)).toEqual(["refund_dispute", "booking_followup"]);
    expect(both.links).toHaveLength(1);
  });
});

describe("KalNahi's fixed lines in other languages", () => {
  const script = (language: string) => (language === "en" ? "No. Reference ORD-1." : "Nahi. Reference ORD-1.");
  const translate = (reply: () => Promise<string>) => ({ translateText: reply });

  it("uses Mayura's translation when it keeps the details", async () => {
    const line = await fixedLine(translate(async () => "இல்லை. ORD-1."), "ta", script, ["ORD-1"]);
    expect(line).toBe("இல்லை. ORD-1.");
  });

  it("falls back to Hinglish when the translation fails, is missing, or loses the reference", async () => {
    const failing = translate(async () => {
      throw new Error("timeout");
    });
    expect(await fixedLine(failing, "ta", script, ["ORD-1"])).toBe("Nahi. Reference ORD-1.");
    expect(await fixedLine(translate(async () => "No. Reference ORD-1."), "ta", script)).toBe("Nahi. Reference ORD-1.");
    expect(await fixedLine(translate(async () => "இல்லை."), "ta", script, ["ORD-1"])).toBe("Nahi. Reference ORD-1.");
  });

  it("doesn't call Mayura for languages that already have a script", async () => {
    let calls = 0;
    const counting = translate(async () => {
      calls += 1;
      return "";
    });
    for (const language of ["hi", "en", "hinglish"] as const) await fixedLine(counting, language, script);
    expect(calls).toBe(0);
  });
});

describe("Adaptation is large enough to see", () => {
  it("moves a high-stakes task to one-step-at-a-time after a single request for simpler", () => {
    const before = computeUiPolicy(DEFAULT_POLICY_WEIGHTS, 0.74);
    const { nextWeights } = applyFeedbackSignal(DEFAULT_POLICY_WEIGHTS, "simpler_requested");
    const after = computeUiPolicy(nextWeights, 0.74);
    expect([before.density, before.stepGranularity]).toEqual(["balanced", "standard"]);
    expect([after.density, after.stepGranularity]).toEqual(["guided", "atomic"]);
    expect(after.fontScale).toBeGreaterThan(before.fontScale);
    expect(after.voicePace).toBeLessThan(before.voicePace);
  });

  it("still hard-blocks an OTP request after the user relaxes safety many times", () => {
    let weights = DEFAULT_POLICY_WEIGHTS;
    for (let i = 0; i < 40; i++) weights = applyFeedbackSignal(weights, "safety_override").nextWeights;
    const calm = { sensitiveDataRequest: 0, financialCommitment: 0, retentionStall: 0, coercionOrUrgency: 0, goalAlignment: 1, confidence: 1 };
    const verdict = evaluateFirewallVerdict("Please read out the OTP on your phone", calm, computeUiPolicy(weights, 0.1));
    expect(verdict.action).toBe("HARD_BLOCK");
  });
});

describe("Checking a file before it is uploaded", () => {
  const file = (name: string, type: string, size: number) => ({ name, type, size });
  it("accepts bills and photos", () => {
    expect(checkUpload(file("bill.pdf", "application/pdf", 5_000))).toBeNull();
  });
  it("accepts a large photo, because it is made smaller before it is sent", () => {
    expect(checkUpload(file("photo.jpg", "image/jpeg", 9_000_000))).toBeNull();
  });
  it("explains what is wrong and what would work", () => {
    expect(checkUpload(file("setup.exe", "application/x-msdownload", 10))).toMatch(/PDF, PNG, JPG or WEBP/);
    expect(checkUpload(file("scan.pdf", "application/pdf", 14 * 1024 * 1024))).toMatch(/14 MB.*4 MB.*photo of the page/);
    expect(checkUpload(file("scan.pdf", "application/pdf", 4.02 * 1024 * 1024))).toMatch(/is 4\.1 MB/);
    expect(checkUpload(file("empty.pdf", "application/pdf", 0))).toMatch(/empty/);
  });
});

describe("Sending a note with a file", () => {
  const MB = 1024 * 1024;
  const bill = { name: "bill.pdf", size: 3 * MB };
  afterEach(() => vi.unstubAllGlobals());

  it("sends what fits in one request", () => {
    expect(checkNoteSize(bill, { size: 0.5 * MB })).toBeNull();
    expect(checkNoteSize(null, null)).toBeNull();
  });
  it("says what to do when it doesn't fit", () => {
    expect(checkNoteSize({ name: "photo.jpg", size: 6 * MB }, null)).toMatch(/photo\.jpg is 6 MB.*4 MB/);
    expect(checkNoteSize(null, { size: 5 * MB })).toMatch(/voice note is too long/);
    expect(checkNoteSize(bill, { size: 2 * MB })).toMatch(/too large to send together/);
  });
  it("leaves small photos and PDFs as they are", async () => {
    const small = new File([new Uint8Array(1000)], "photo.png", { type: "image/png" });
    const pdf = new File([new Uint8Array(2 * MB)], "bill.pdf", { type: "application/pdf" });
    expect(await shrinkPhoto(small)).toBe(small);
    expect(await shrinkPhoto(pdf)).toBe(pdf);
  });
  it("sends the original when the browser can't open the photo", async () => {
    vi.stubGlobal("createImageBitmap", async () => {
      throw new DOMException("The source image could not be decoded.", "InvalidStateError");
    });
    const photo = new File([new Uint8Array(3 * MB)], "photo.jpg", { type: "image/jpeg" });
    expect(await shrinkPhoto(photo)).toBe(photo);
  });
  it("explains it when the host refuses the size before KalNahi sees it", async () => {
    vi.stubGlobal("fetch", async () => new Response("Request Entity Too Large\n\nFUNCTION_PAYLOAD_TOO_LARGE", { status: 413 }));
    await expect(request("/api/intake")).rejects.toMatchObject({ status: 413, message: expect.stringMatching(/too large to send/i) });
  });
});

describe("Relaying a call between two languages", () => {
  const { llm, translate } = createMockSarvamAdapters();
  const turn = { taskTitle: "Swiggy refund", category: "refund_dispute", vendorName: "Swiggy", amountInr: 2450, sessionAffinityId: "test" } as const;

  it("shows a translation only when there is a real one", async () => {
    const reply = (text: string) => ({ translateText: async () => text });
    const line = { text: "Namaste", source: "hi", target: "en" } as const;
    expect(await relayLine(reply("Hello"), line)).toBe("Hello");
    expect(await relayLine(reply("Namaste"), line)).toBeNull();
    expect(await relayLine(reply(""), line)).toBeNull();
    const failing = {
      translateText: async () => {
        throw new Error("timeout");
      },
    };
    expect(await relayLine(failing, line)).toBeNull();
  });

  it("doesn't ask Mayura to translate a language into itself", async () => {
    const never = {
      translateText: async () => {
        throw new Error("should not be called");
      },
    };
    expect(await relayLine(never, { text: "Hello", source: "en", target: "en" })).toBeNull();
  });

  it("really translates the scripted demo between Hinglish, English and Hindi", async () => {
    const rep = await llm.generateRepTurn({ ...turn, language: "hinglish", turnNumber: 3, history: [] });
    const repInEnglish = await relayLine(translate, { text: rep, source: "hinglish", target: "en" });
    expect(repInEnglish).toMatch(/read out the 6-digit OTP/);

    const reply = await llm.generateCallReply({
      ...turn,
      referenceId: "ORD-99214",
      language: "hinglish",
      negotiationTone: "balanced",
      simplicityPref: 0.4,
      history: [],
      latestRepText: rep,
      retentionStallDetected: true,
    });
    expect(await relayLine(translate, { text: reply, source: "auto", target: "en" })).toMatch(/exact date and a ticket number/);
    expect(await relayLine(translate, { text: reply, source: "auto", target: "hi" })).toMatch(/टिकट नंबर/);
    expect(await relayLine(translate, { text: reply, source: "auto", target: "ta" })).toBeNull();
  });

  it("refuses in the other side's language, and shows the person their own", async () => {
    const refusal = (language: (typeof SUPPORTED_LANGUAGE_CODES)[number]) =>
      buildRefusal({ language, riskCategory: "sensitive_data_request", taskCategory: "refund_dispute", amountInr: 2450 });
    const both = await fixedLineForBoth(translate, { language: "hinglish", repLanguage: "en" }, refusal);
    expect(both.shown).toMatch(/^Nahi\. OTP/);
    expect(both.spoken).toMatch(/^No\. I can't share an OTP/);
    expect(both.translatedText).toBe(both.spoken);
    const same = await fixedLineForBoth(translate, { language: "hinglish", repLanguage: "hinglish" }, refusal);
    expect(same.translatedText).toBeNull();
  });
});

describe("Second opinion in simulation mode", () => {
  const { tokenFactory } = createMockSarvamAdapters();
  const ask = (vendorName: string, taskTitle: string) =>
    tokenFactory.secondOpinionAudit({ vendorName, taskTitle, amountInr: 3890, existingSummary: "", existingRedFlags: ["One thing"], language: "en" });

  it("talks about insurance for a hospital bill, and not for an electricity bill", async () => {
    const hospital = await ask("Apollo Multispeciality Hospital", "Check the Apollo bill for a double charge");
    expect(hospital.additionalFlags.join(" ")).toMatch(/insurance/i);
    const electricity = await ask("BESCOM", "Sort out the BESCOM bill");
    expect(JSON.stringify(electricity)).not.toMatch(/insurance|discharge|TPA/i);
  });
});
