import type { SupportedLanguage, TaskCategory } from "@/domain/policyEngine";
import { formatInr } from "@/lib/utils";
import type { DecomposedTaskItem, ParsedDocumentResult, TaskDecompositionResult } from "../types";
import { writeDraft } from "./drafts";

const CATEGORY_WORDS: ReadonlyArray<[RegExp, TaskCategory]> = [
  [/appointment|reschedule|dentist|\bslot\b/, "booking_followup"],
  [/refund|swiggy|zomato|amazon|flipkart|myntra|order|airline|indigo|overcharge|chargeback|cancelled/, "refund_dispute"],
  [/hospital|discharge|prescription|clinic|medicine|doctor|insurance|claim|apollo|fortis|diagnostic|\blab\b/, "health_admin"],
  [/bill|notice|\btax\b|electricity|bescom|challan|legal|\bbank\b|statement|penalty|surcharge/, "notice_decoder"],
  [/\bbook|plumber|service|follow[\s-]?up|call\s+kar/, "booking_followup"],
];

export function detectCategory(text: string): TaskCategory {
  const lower = text.toLowerCase();
  return CATEGORY_WORDS.find(([words]) => words.test(lower))?.[1] ?? "general";
}

const VENDORS: ReadonlyArray<[RegExp, string]> = [
  [/swiggy/i, "Swiggy"],
  [/zomato/i, "Zomato"],
  [/amazon/i, "Amazon"],
  [/flipkart/i, "Flipkart"],
  [/myntra/i, "Myntra"],
  [/indigo/i, "IndiGo"],
  [/irctc/i, "IRCTC"],
  [/airtel/i, "Airtel"],
  [/\bjio\b/i, "Jio"],
  [/bescom/i, "BESCOM"],
  [/apollo/i, "Apollo"],
  [/fortis/i, "Fortis"],
];

/** Only names the person actually used. Nothing is made up when there is none. */
function detectVendor(text: string): string | null {
  const known = VENDORS.find(([pattern]) => pattern.test(text))?.[1];
  if (known) return known;
  const doctor = text.match(/\bdr\.?\s+([a-z]{3,})/i)?.[1];
  if (doctor) return `Dr. ${doctor.charAt(0).toUpperCase()}${doctor.slice(1).toLowerCase()}`;
  if (/dentist/i.test(text)) return "Dentist";
  return null;
}

function detectAmount(text: string): number | null {
  const digits = text.match(/(?:₹|\brs\.?|\binr)\s*([\d,]+(?:\.\d{1,2})?)/i)?.[1];
  const value = digits ? Number(digits.replace(/,/g, "")) : NaN;
  return Number.isFinite(value) ? value : null;
}

const STAKES: Record<TaskCategory, number> = {
  health_admin: 0.86,
  notice_decoder: 0.76,
  refund_dispute: 0.72,
  booking_followup: 0.45,
  general: 0.45,
};

function titleFor(category: TaskCategory, vendor: string | null, amount: string | null, clause: string): string {
  switch (category) {
    case "refund_dispute":
      return `Get the ${[amount, vendor].filter(Boolean).join(" ")}${amount || vendor ? " " : ""}refund`;
    case "health_admin":
      return vendor ? `Check the ${vendor} bill` : "Check the medical bill";
    case "notice_decoder":
      return vendor ? `Sort out the ${vendor} bill` : "Sort out the bill";
    case "booking_followup":
      if (vendor === "Dentist") return "Move the dentist appointment";
      return vendor ? `Move the ${vendor} appointment` : "Move the appointment";
    case "general":
      return clause.length > 58 ? `${clause.slice(0, 57).trimEnd()}…` : clause || "Follow up on this";
  }
}

function makeTask(
  clause: string,
  index: number,
  language: SupportedLanguage,
  simplicityPref: number,
  doc: ParsedDocumentResult | null
): DecomposedTaskItem {
  const source = doc ? `${doc.vendorName ?? ""} ${doc.plainSummary}` : clause;
  const detected = detectCategory(doc && doc.vendorName === null ? clause : source);
  const category: TaskCategory =
    doc?.docType === "medical" ? "health_admin" : doc?.docType === "bill" ? "notice_decoder" : detected;

  const vendorName = doc?.vendorName ?? detectVendor(clause);
  const referenceId = doc?.referenceId ?? clause.match(/\b[A-Z]{2,}-?\d{3,}\b/)?.[0] ?? null;
  const amountInr = doc?.amountInr ?? detectAmount(clause);
  const amount = amountInr ? formatInr(amountInr) : null;
  const stakesScore = STAKES[category];
  const them = vendorName ?? "them";
  const facts = [vendorName, referenceId ? `reference ${referenceId}` : null, amount].filter(Boolean).join(", ");
  const calls = category === "refund_dispute" || category === "booking_followup";
  const found = doc?.redFlags.length ?? 0;

  return {
    tempKey: `t_${index + 1}`,
    title: titleFor(category, vendorName, amount, clause),
    category,
    priorityScore: Math.round(stakesScore * 100),
    stakesScore,
    dueDate: doc ? doc.dueDate : new Date(Date.now() + (stakesScore >= 0.75 ? 2 : 4) * 86_400_000).toISOString(),
    vendorName,
    referenceId,
    amountInr,
    steps: [
      {
        title: doc ? "Check what KalNahi found" : "Check the details are right",
        descriptionPlain: facts ? `${facts}.` : `"${clause.slice(0, 120)}"`,
        stepType: "review_doc",
      },
      {
        title: "Send the message",
        descriptionPlain: "It's written. Change anything you like, then send it so there's a record.",
        stepType: "send_draft",
      },
      {
        title: `Call ${them}`,
        descriptionPlain: "Practise it with KalNahi first. It stops the moment anyone asks for an OTP or card number.",
        stepType: "make_call",
      },
      {
        title: category === "booking_followup" ? "Keep the booking number" : "Keep the ticket number",
        descriptionPlain: "Write it down before you hang up, so you can pick this up any day.",
        stepType: "confirm_outcome",
      },
    ],
    memorySummary: doc
      ? found > 0
        ? `KalNahi read the document and found ${found} ${found === 1 ? "thing" : "things"} to check before you pay.`
        : "The document is here, and the message is written."
      : `The message to ${them} is written, and you can practise the call.`,
    nextAction: found > 0 ? "Check what KalNahi found, then send the message." : calls ? "Send the message, or practise the call." : "Read the message and send it.",
    spokenScript:
      language === "en"
        ? `Your ${vendorName ? `${vendorName} task` : "task"} is ready. Check the details, then send the message or practise the call.`
        : `${vendorName ? `${vendorName} wala kaam` : "Aapka kaam"} ready hai. Pehle details dekh lijiye, phir message bhej dijiye ya call ki practice kijiye.`,
    draft: {
      channel: category === "booking_followup" ? "whatsapp" : "email",
      ...writeDraft({
        language,
        category,
        vendorName: vendorName === "Dentist" ? null : vendorName,
        referenceId,
        amountInr,
        tone: stakesScore >= 0.75 ? "firm" : "balanced",
        simple: simplicityPref >= 0.65,
      }),
    },
  };
}

/** Splits one messy note into linked tasks at "and", "aur", "plus" and similar joins. */
export function decompose(input: {
  text: string;
  language: SupportedLanguage;
  documentContext?: ParsedDocumentResult | null;
  simplicityPref: number;
}): TaskDecompositionResult {
  const doc = input.documentContext ?? null;
  // The route adds the document's summary to the note. Only the person's own words are split.
  const own = input.text
    .split("\n")
    .filter((line) => !doc || !line.includes(doc.plainSummary))
    .join("\n")
    .trim();

  const parts = own
    .split(/\b(?:and also|aur sath hi|and then|plus|and|aur)\b|;/i)
    .map((c) => c.trim())
    .filter((c) => c.length > 8);
  const clauses = parts.length >= 2 ? parts.slice(0, 3) : [own || (doc?.vendorName ? doc.plainSummary : null) || (doc ? "Go through the new document" : "Follow up on this")];
  const tasks = clauses.map((clause, i) => makeTask(clause, i, input.language, input.simplicityPref, i === 0 ? doc : null));

  const links: TaskDecompositionResult["links"] = tasks.slice(1).map((task, i) => ({
    sourceTempKey: tasks[i]?.tempKey ?? task.tempKey,
    targetTempKey: task.tempKey,
    relationType: "shares_entity",
    sharedEntity: { contextNote: "Both came from the same note" },
  }));
  return { tasks, links };
}
