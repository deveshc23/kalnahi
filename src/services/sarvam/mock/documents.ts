import type { SupportedLanguage } from "@/domain/policyEngine";
import type { ParsedDocumentResult } from "../types";

/**
 * Readings of the four files in test-fixtures/, matched by file name.
 * The simulation can't read anything else, and says so instead of pretending.
 */
type Reading = Omit<ParsedDocumentResult, "dueDate" | "plainSummary" | "rawTextPreview"> & {
  dueInDays: number | null;
  summary: { en: string; hi: string };
};

const APOLLO: Reading = {
  docType: "medical",
  vendorName: "Apollo Multispeciality Hospital",
  referenceId: "INV-AP-88214",
  amountInr: 18450,
  dueInDays: 2,
  extractedFields: {
    Invoice: "INV-AP-88214",
    Doctor: "Dr. R. Kulkarni",
    "Total to pay": "₹18,450",
    "Charged twice": "Consumables Pack B, ₹2,200",
    "Insurance deadline": "48 hours after discharge",
  },
  redFlags: [
    "Consumables Pack B (₹2,200) is on line 4 and again on line 9.",
    "The insurance claim has to go in within 48 hours of discharge.",
  ],
  summary: {
    en: "The bill is ₹18,450, but one ₹2,200 consumables pack is charged twice. Ask the billing desk to correct it before you pay.",
    hi: "बिल ₹18,450 का है, लेकिन ₹2,200 का एक सामान दो बार जोड़ा गया है। भुगतान से पहले बिलिंग डेस्क से ठीक करवाइए।",
  },
  ocrConfidence: 0.94,
};

const BESCOM: Reading = {
  docType: "bill",
  vendorName: "BESCOM",
  referenceId: "REF-IN-55910",
  amountInr: 3890,
  dueInDays: 3,
  extractedFields: {
    "Bill number": "REF-IN-55910",
    "Units used": "412",
    "Total due": "₹3,890",
    "Surcharge without a breakdown": "₹420",
    "Late fee after the due date": "₹250",
  },
  redFlags: ["₹420 is added as an adjustment surcharge with no breakdown.", "Paying late adds ₹250."],
  summary: {
    en: "The electricity bill is ₹3,890. It includes a ₹420 surcharge that nobody explains. Ask for the breakdown before the due date.",
    hi: "बिजली का बिल ₹3,890 का है। इसमें ₹420 का सरचार्ज है जिसका कोई हिसाब नहीं दिया गया। आख़िरी तारीख़ से पहले इसका ब्योरा माँगिए।",
  },
  ocrConfidence: 0.93,
};

const INDIGO: Reading = {
  docType: "notice",
  vendorName: "IndiGo",
  referenceId: "IND-RF-77402",
  amountInr: 6840,
  dueInDays: 3,
  extractedFields: {
    PNR: "XY8K2P",
    "Fare paid": "₹6,840",
    "Deduction": "₹1,850",
    "What they offer": "₹4,990 voucher, valid 90 days",
  },
  redFlags: [
    "₹1,850 is cut as a convenience charge, though the airline cancelled the flight.",
    "Taking the voucher means giving up the cash refund.",
  ],
  summary: {
    en: "IndiGo cancelled the flight, so the full ₹6,840 refund is due. They offer a ₹4,990 voucher instead. Don't accept it if you want your money back.",
    hi: "IndiGo ने फ़्लाइट रद्द की है, इसलिए पूरे ₹6,840 का refund बनता है। वे बदले में ₹4,990 का वाउचर दे रहे हैं। पैसे वापस चाहिए तो वाउचर मत लीजिए।",
  },
  ocrConfidence: 0.95,
};

const LAB_RECEIPT: Reading = {
  docType: "receipt",
  vendorName: "Sharma Diagnostics",
  referenceId: "SD-309",
  amountInr: 1950,
  dueInDays: null,
  extractedFields: {
    "Memo number": "SD-309",
    "Total paid": "₹1,950",
    "Vitamin D test": "₹950",
    "Express report fee": "₹300",
  },
  redFlags: ["A handwritten note says the ₹950 Vitamin D test was already paid."],
  summary: {
    en: "This looks like a ₹1,950 receipt from a diagnostics lab. A note on it says the ₹950 Vitamin D test was already paid, so check that with them.",
    hi: "यह ₹1,950 की लैब रसीद लगती है। इस पर लिखा है कि ₹950 का विटामिन D टेस्ट पहले ही चुका दिया गया था, इसलिए लैब से पूछ लीजिए।",
  },
  // Below the point where KalNahi trusts its own reading.
  ocrConfidence: 0.52,
};

const UNREAD: Reading = {
  docType: "general",
  vendorName: null,
  referenceId: null,
  amountInr: null,
  dueInDays: null,
  extractedFields: {},
  redFlags: [],
  summary: {
    en: "This is the demo simulation, so KalNahi hasn't read your file. It can only show the sample documents from the test-fixtures folder. Connect a Sarvam key to read your own.",
    hi: "यह डेमो है, इसलिए KalNahi ने आपकी फ़ाइल नहीं पढ़ी है। अभी सिर्फ़ test-fixtures फ़ोल्डर के नमूने दिखाए जा सकते हैं। अपनी फ़ाइल पढ़वाने के लिए Sarvam key जोड़िए।",
  },
  ocrConfidence: 0,
};

const BY_NAME: ReadonlyArray<[RegExp, Reading]> = [
  [/apollo|discharge/i, APOLLO],
  [/bescom|electricity/i, BESCOM],
  [/indigo/i, INDIGO],
  [/blurry|clinic_receipt/i, LAB_RECEIPT],
];

export function readFixture(fileName: string, language: SupportedLanguage): ParsedDocumentResult {
  const { dueInDays, summary, ...reading } = BY_NAME.find(([pattern]) => pattern.test(fileName))?.[1] ?? UNREAD;
  return {
    ...reading,
    dueDate: dueInDays === null ? null : new Date(Date.now() + dueInDays * 86_400_000).toISOString(),
    plainSummary: language === "hi" ? summary.hi : summary.en,
    rawTextPreview: "",
  };
}
