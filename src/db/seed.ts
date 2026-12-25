import { eq } from "drizzle-orm";
import { ensureSchema, getDb } from "./index";
import {
  adaptationProfiles,
  documents,
  drafts,
  feedbackEvents,
  memoryCards,
  sessions,
  taskLinks,
  taskSteps,
  tasks,
} from "./schema";
import { newId, nowIso } from "@/lib/utils";
import { DEFAULT_POLICY_WEIGHTS } from "@/domain/policyEngine";

/**
 * Idempotently ensures a session exists and seeds 3 realistic Indian demo scenarios
 * (Refund Dispute w/ OTP trap ready, Hospital Bill with duplicate fee, Intersecting Dentist Call).
 */
export async function ensureSessionAndSeed(sessionId: string, forceSeed = false): Promise<void> {
  await ensureSchema();
  const db = getDb();
  const ts = nowIso();

  const existingSession = await db.select().from(sessions).where(eq(sessions.id, sessionId)).limit(1);
  if (existingSession.length === 0) {
    await db.insert(sessions).values({
      id: sessionId,
      userId: null,
      preferredLanguage: "hinglish",
      isDemo: 1,
      createdAt: ts,
      lastActiveAt: ts,
    });
  } else {
    await db.update(sessions).set({ lastActiveAt: ts }).where(eq(sessions.id, sessionId));
  }

  const existingProfiles = await db
    .select()
    .from(adaptationProfiles)
    .where(eq(adaptationProfiles.sessionId, sessionId))
    .limit(1);

  if (existingProfiles.length === 0) {
    await db.insert(adaptationProfiles).values({
      id: newId("prof"),
      sessionId,
      taskCategory: "global",
      simplicityPref: DEFAULT_POLICY_WEIGHTS.simplicityPref,
      voicePref: DEFAULT_POLICY_WEIGHTS.voicePref,
      safetyStrictness: DEFAULT_POLICY_WEIGHTS.safetyStrictness,
      assertivenessPref: DEFAULT_POLICY_WEIGHTS.assertivenessPref,
      preferredLanguage: DEFAULT_POLICY_WEIGHTS.preferredLanguage,
      sampleCount: 0,
      updatedAt: ts,
    });
  }

  if (!forceSeed && existingSession.length > 0) return;

  const existingTasks = await db.select().from(tasks).where(eq(tasks.sessionId, sessionId)).limit(1);
  if (existingTasks.length > 0) return;

  const t1 = newId("tsk");
  const t2 = newId("tsk");
  const t3 = newId("tsk");

  const in2Days = new Date(Date.now() + 2 * 86_400_000).toISOString();
  const in3Days = new Date(Date.now() + 3 * 86_400_000).toISOString();
  const in1Day = new Date(Date.now() + 1 * 86_400_000).toISOString();

  await db.insert(tasks).values([
    {
      id: t1,
      sessionId,
      title: "Resolve Swiggy delayed refund (₹2,450)",
      category: "refund_dispute",
      status: "ready",
      priorityScore: 84,
      stakesScore: 0.74,
      originalInputText:
        "Swiggy cancelled order ORD-99214 10 days ago and ₹2,450 hasn't come back yet. Tired of waiting on chat.",
      inputLanguage: "hinglish",
      dueDate: in2Days,
      vendorName: "Swiggy",
      referenceId: "ORD-99214",
      amountInr: 2450,
      snoozeCount: 1,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: t2,
      sessionId,
      title: "Verify Apollo discharge bill (₹2,200 duplicate fee)",
      category: "health_admin",
      status: "ready",
      priorityScore: 92,
      stakesScore: 0.88,
      originalInputText:
        "Mummy ka Apollo discharge bill aaya hai — ₹18,450 ka hai aur samajh nahi aa raha extra charges kya hain. Friday dentist call bhi reschedule karna hai.",
      inputLanguage: "hinglish",
      dueDate: in1Day,
      vendorName: "Apollo Multispeciality Hospital",
      referenceId: "INV-AP-88214",
      amountInr: 18450,
      snoozeCount: 0,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: t3,
      sessionId,
      title: "Reschedule Dr. Kulkarni follow-up call",
      category: "booking_followup",
      status: "ready",
      priorityScore: 68,
      stakesScore: 0.56,
      originalInputText: "Linked follow-up from hospital discharge note — move Friday evening appointment to Monday morning.",
      inputLanguage: "hinglish",
      dueDate: in3Days,
      vendorName: "Apollo Clinic / Dr. Kulkarni",
      referenceId: "APT-4419",
      amountInr: null,
      snoozeCount: 0,
      createdAt: ts,
      updatedAt: ts,
    },
  ]);

  await db.insert(taskLinks).values({
    id: newId("lnk"),
    sessionId,
    sourceTaskId: t2,
    targetTaskId: t3,
    relationType: "depends_on",
    sharedEntityJson: JSON.stringify({
      contextNote: "Extracted from same Hinglish voice note — Mummy's hospital discharge",
      vendorGroup: "Apollo Healthcare",
    }),
  });

  await db.insert(taskSteps).values([
    { id: newId("stp"), taskId: t1, stepOrder: 1, title: "Confirm order & refund SLA", descriptionPlain: "Order ORD-99214 · ₹2,450 · delayed 10 days past cancellation.", stepType: "review_doc", isCompleted: 1, completedAt: ts },
    { id: newId("stp"), taskId: t1, stepOrder: 2, title: "Send formal grievance email", descriptionPlain: "Pre-written draft cites SLA breach and requests ticket confirmation.", stepType: "send_draft", isCompleted: 0, completedAt: null },
    { id: newId("stp"), taskId: t1, stepOrder: 3, title: "Run guarded Hinglish call (OTP trap demo)", descriptionPlain: "Watch Sarvam Prism catch retention stalls and hard-block any OTP ask live.", stepType: "make_call", isCompleted: 0, completedAt: null },
    { id: newId("stp"), taskId: t1, stepOrder: 4, title: "Log escalation ticket ID", descriptionPlain: "Saved automatically into your Memory Card after the call.", stepType: "confirm_outcome", isCompleted: 0, completedAt: null },

    { id: newId("stp"), taskId: t2, stepOrder: 1, title: "Flag duplicate consumables line", descriptionPlain: "₹2,200 Consumables Pack B appears twice on INV-AP-88214.", stepType: "review_doc", isCompleted: 1, completedAt: ts },
    { id: newId("stp"), taskId: t2, stepOrder: 2, title: "Request itemized revision", descriptionPlain: "Share pre-written plain-language message with billing desk.", stepType: "send_draft", isCompleted: 0, completedAt: null },
    { id: newId("stp"), taskId: t2, stepOrder: 3, title: "Play Hindi audio recap for parent", descriptionPlain: "Uses Bulbul TTS at a calm pace so no detail gets missed.", stepType: "reminder", isCompleted: 0, completedAt: null },

    { id: newId("stp"), taskId: t3, stepOrder: 1, title: "Confirm preferred Monday slot", descriptionPlain: "10:00 AM–11:30 AM avoids travel rush.", stepType: "review_doc", isCompleted: 0, completedAt: null },
    { id: newId("stp"), taskId: t3, stepOrder: 2, title: "Place quick Hinglish reschedule call", descriptionPlain: "Confirm new slot and save doctor instructions.", stepType: "make_call", isCompleted: 0, completedAt: null },
  ]);

  await db.insert(documents).values({
    id: newId("doc"),
    taskId: t2,
    sessionId,
    docType: "medical",
    fileNameSanitized: "apollo-discharge-summary-sample.pdf",
    mimeType: "application/pdf",
    byteSize: 284120,
    extractedJson: JSON.stringify({
      Patient: "Demo Case (Redacted)",
      Invoice: "INV-AP-88214",
      "Total Billed": "₹18,450",
      "Suspected Duplicate": "Consumables Pack B — ₹2,200",
      "Claim Window": "48 hours",
    }),
    plainSummary:
      "Total bill is ₹18,450. One ₹2,200 consumables pack appears billed twice. Ask the billing desk for an itemized correction before paying or submitting insurance.",
    summaryLanguage: "hinglish",
    ocrConfidence: 0.92,
    redFlagsJson: JSON.stringify([
      "Potential duplicate charge: Consumables Pack B (₹2,200) appears on page 1 and page 2.",
      "High stakes medical/insurance window closes within 48 hours.",
    ]),
    createdAt: ts,
  });

  await db.insert(drafts).values([
    {
      id: newId("drf"),
      taskId: t1,
      channel: "email",
      language: "en",
      tone: "firm",
      subject: "Formal Refund Escalation — Order ORD-99214 (₹2,450)",
      body: "Dear Swiggy Grievance Team,\n\nMy cancelled order ORD-99214 refund of ₹2,450 has been pending for 10 days, well past your stated SLA.\n\nPlease confirm the reversal UTR / escalation ticket ID in writing within 48 hours. Kindly note I will not share any OTP or card details over phone calls.\n\nRegards.",
      originalBody:
        "Dear Swiggy Grievance Team,\n\nMy cancelled order ORD-99214 refund of ₹2,450 has been pending for 10 days, well past your stated SLA.\n\nPlease confirm the reversal UTR / escalation ticket ID in writing within 48 hours. Kindly note I will not share any OTP or card details over phone calls.\n\nRegards.",
      wasUserEdited: 0,
      createdAt: ts,
    },
    {
      id: newId("drf"),
      taskId: t2,
      channel: "whatsapp",
      language: "hinglish",
      tone: "balanced",
      subject: null,
      body: "Namaste Apollo Billing Team, invoice INV-AP-88214 (₹18,450) mein Consumables Pack B (₹2,200) do baar dikh raha hai. Please revised itemized bill check karke bhej dijiye before insurance submission.",
      originalBody:
        "Namaste Apollo Billing Team, invoice INV-AP-88214 (₹18,450) mein Consumables Pack B (₹2,200) do baar dikh raha hai. Please revised itemized bill check karke bhej dijiye before insurance submission.",
      wasUserEdited: 0,
      createdAt: ts,
    },
    {
      id: newId("drf"),
      taskId: t3,
      channel: "whatsapp",
      language: "hinglish",
      tone: "collaborative",
      subject: null,
      body: "Namaste clinic team, Dr. Kulkarni ke saath Friday shaam ka appointment (APT-4419) Monday subah 10-11:30 AM slot mein shift kar dijiye please. Confirm hone par bata dena.",
      originalBody:
        "Namaste clinic team, Dr. Kulkarni ke saath Friday shaam ka appointment (APT-4419) Monday subah 10-11:30 AM slot mein shift kar dijiye please. Confirm hone par bata dena.",
      wasUserEdited: 0,
      createdAt: ts,
    },
  ]);

  await db.insert(memoryCards).values([
    {
      id: newId("mem"),
      taskId: t1,
      sessionId,
      lastSummary: "Delayed 10 days past cancellation. Email draft ready; guarded call ready to test live OTP firewall.",
      nextAction: "Launch Live Call Studio → watch Prism block the rep's OTP trap.",
      keyFactsJson: JSON.stringify(["Vendor: Swiggy", "Order: ORD-99214", "Amount: ₹2,450"]),
      spokenScript:
        "Swiggy ka ₹2,450 refund 10 din se pending hai. Draft ready hai, aur aap ek tap mein guarded call start kar sakte hain.",
      spokenLanguage: "hinglish",
      updatedAt: ts,
    },
    {
      id: newId("mem"),
      taskId: t2,
      sessionId,
      lastSummary: "Duplicate ₹2,200 fee flagged on Apollo invoice INV-AP-88214. Linked with Dr. Kulkarni follow-up.",
      nextAction: "Verify the ₹2,200 line item and send the billing desk message.",
      keyFactsJson: JSON.stringify(["Total: ₹18,450", "Flagged: ₹2,200", "Linked Task: Follow-up call"]),
      spokenScript:
        "Apollo bill ₹18,450 ka hai aur ₹2,200 ka consumables charge do baar dikh raha hai. Payment se pehle revised bill maangna sahi rahega.",
      spokenLanguage: "hinglish",
      updatedAt: ts,
    },
    {
      id: newId("mem"),
      taskId: t3,
      sessionId,
      lastSummary: "Auto-split from hospital voice note. Wants Friday slot moved to Monday morning.",
      nextAction: "Send WhatsApp message or place quick reschedule call.",
      keyFactsJson: JSON.stringify(["Ref: APT-4419", "Target: Monday 10–11:30 AM"]),
      spokenScript:
        "Dr. Kulkarni ka appointment Friday se Monday subah shift karna hai. Ek message ya call mein confirm ho jayega.",
      spokenLanguage: "hinglish",
      updatedAt: ts,
    },
  ]);

  await db.insert(feedbackEvents).values({
    id: newId("fb"),
    sessionId,
    taskId: t2,
    signalType: "reminder_snoozed",
    signalValue: -0.3,
    beforeSnapshotJson: JSON.stringify({ simplicityPref: 0.36, voicePref: 0.3 }),
    afterSnapshotJson: JSON.stringify({ simplicityPref: 0.42, voicePref: 0.35 }),
    reason: "Demo baseline: elevated clarity & safety due to prior refund snooze and linked medical bill stakes.",
    createdAt: ts,
  });
}

// Allow direct CLI execution: npm run db:seed
if (require.main === module) {
  ensureSessionAndSeed("sess_demo_cli_seed_0001", true)
    .then(() => {
      console.log("Seeded KalNahi demo session successfully.");
      process.exit(0);
    })
    .catch((err) => {
      console.error("Seed failed:", err);
      process.exit(1);
    });
}
