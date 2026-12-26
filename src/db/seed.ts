import { and, eq, inArray } from "drizzle-orm";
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
import { SAMPLE_NOTES } from "@/domain/samples";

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
      title: "Get the ₹2,450 Swiggy refund",
      category: "refund_dispute",
      status: "ready",
      priorityScore: 84,
      stakesScore: 0.74,
      originalInputText: SAMPLE_NOTES.refund,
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
      title: "Check the Apollo bill for a double charge",
      category: "health_admin",
      status: "ready",
      priorityScore: 92,
      stakesScore: 0.88,
      originalInputText: SAMPLE_NOTES.bill,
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
      title: "Move Dr. Kulkarni to Monday morning",
      category: "booking_followup",
      status: "ready",
      priorityScore: 68,
      stakesScore: 0.56,
      originalInputText: SAMPLE_NOTES.appointment,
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
      contextNote: "Both came from one voice note about Mummy's hospital discharge",
      vendorGroup: "Apollo Healthcare",
    }),
  });

  await db.insert(taskSteps).values([
    { id: newId("stp"), taskId: t1, stepOrder: 1, title: "Confirm the order and the delay", descriptionPlain: "Order ORD-99214 was cancelled 10 days ago. The ₹2,450 hasn't come back.", stepType: "review_doc", isCompleted: 1, completedAt: ts },
    { id: newId("stp"), taskId: t1, stepOrder: 2, title: "Send the complaint email", descriptionPlain: "It says the refund is late and asks for a ticket number.", stepType: "send_draft", isCompleted: 1, completedAt: ts },
    { id: newId("stp"), taskId: t1, stepOrder: 3, title: "Call Swiggy support", descriptionPlain: "Practise it with KalNahi first. It stops the moment anyone asks for your OTP.", stepType: "make_call", isCompleted: 0, completedAt: null },
    { id: newId("stp"), taskId: t1, stepOrder: 4, title: "Keep the ticket number", descriptionPlain: "Write it down before you hang up, so you can pick this up any day.", stepType: "confirm_outcome", isCompleted: 0, completedAt: null },

    { id: newId("stp"), taskId: t2, stepOrder: 1, title: "Find the double charge", descriptionPlain: "Consumables Pack B, ₹2,200, is on invoice INV-AP-88214 twice.", stepType: "review_doc", isCompleted: 1, completedAt: ts },
    { id: newId("stp"), taskId: t2, stepOrder: 2, title: "Ask the billing desk to correct it", descriptionPlain: "The WhatsApp message is ready. Read it once and send it.", stepType: "send_draft", isCompleted: 0, completedAt: null },
    { id: newId("stp"), taskId: t2, stepOrder: 3, title: "Play the recap for your parent", descriptionPlain: "A short spoken summary at a calm pace, so nothing gets missed.", stepType: "reminder", isCompleted: 0, completedAt: null },

    { id: newId("stp"), taskId: t3, stepOrder: 1, title: "Pick a time on Monday", descriptionPlain: "10:00 to 11:30 in the morning avoids the traffic.", stepType: "review_doc", isCompleted: 0, completedAt: null },
    { id: newId("stp"), taskId: t3, stepOrder: 2, title: "Call the clinic to move it", descriptionPlain: "Practise it with KalNahi first, then ask them to confirm the new time.", stepType: "make_call", isCompleted: 0, completedAt: null },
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
      Patient: "Name hidden (sample bill)",
      Invoice: "INV-AP-88214",
      "Total billed": "₹18,450",
      "Charged twice": "Consumables Pack B, ₹2,200",
      "Claim window": "48 hours",
    }),
    plainSummary:
      "The bill is ₹18,450, and one ₹2,200 consumables pack looks charged twice. Ask the billing desk to correct it before you pay or send it to insurance.",
    summaryLanguage: "hinglish",
    ocrConfidence: 0.92,
    redFlagsJson: JSON.stringify([
      "Consumables Pack B (₹2,200) is on line 4 and again on line 9.",
      "The insurance claim has to go in within 48 hours.",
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
      subject: "Refund not received: order ORD-99214 (₹2,450)",
      body: "Dear Swiggy Grievance Team,\n\nMy cancelled order ORD-99214 refund of ₹2,450 has been pending for 10 days, well past the time you promised.\n\nPlease confirm the reversal UTR or escalation ticket number in writing within 48 hours. I will not share any OTP or card details over the phone.\n\nRegards.",
      originalBody:
        "Dear Swiggy Grievance Team,\n\nMy cancelled order ORD-99214 refund of ₹2,450 has been pending for 10 days, well past the time you promised.\n\nPlease confirm the reversal UTR or escalation ticket number in writing within 48 hours. I will not share any OTP or card details over the phone.\n\nRegards.",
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
      lastSummary: "The refund is 10 days late, and Swiggy hasn't answered your complaint email.",
      nextAction: "Practise the call. KalNahi asks for the refund, and refuses if anyone wants your OTP.",
      keyFactsJson: JSON.stringify(["Vendor: Swiggy", "Order: ORD-99214", "Amount: ₹2,450"]),
      spokenScript:
        "Swiggy ka ₹2,450 refund 10 din se pending hai. Draft ready hai, aur aap ek tap mein call ki practice kar sakte hain.",
      spokenLanguage: "hinglish",
      updatedAt: ts,
    },
    {
      id: newId("mem"),
      taskId: t2,
      sessionId,
      lastSummary: "KalNahi found a ₹2,200 charge that appears twice on invoice INV-AP-88214.",
      nextAction: "Check the ₹2,200 line, then send the message to the billing desk.",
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
      lastSummary: "Friday evening doesn't work. You want Monday morning instead.",
      nextAction: "Send the WhatsApp message, or call the clinic.",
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
    reason: "Sample: the refund was put off once, so KalNahi starts with clearer steps and a short recap.",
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

/** Removes the sample tasks. The person's own tasks stay, and so does what they taught KalNahi while looking around. */
export async function clearSamples(sessionId: string): Promise<void> {
  await ensureSchema();
  const db = getDb();
  const samples = await db
    .select({ id: tasks.id, createdAt: tasks.createdAt })
    .from(tasks)
    .where(and(eq(tasks.sessionId, sessionId), inArray(tasks.originalInputText, Object.values(SAMPLE_NOTES))));
  if (samples.length === 0) return;

  // The samples bring one thing "learned" with them, saved in the same instant.
  await db.delete(feedbackEvents).where(
    and(
      eq(feedbackEvents.sessionId, sessionId),
      inArray(
        feedbackEvents.createdAt,
        samples.map((t) => t.createdAt)
      )
    )
  );
  // Their steps, messages, links and calls go with them.
  await db.delete(tasks).where(
    inArray(
      tasks.id,
      samples.map((t) => t.id)
    )
  );
}
