import type { SupportedLanguage, TaskCategory } from "@/domain/policyEngine";
import type { PrismScores } from "@/domain/firewall";
import { detectDeterministicRisks } from "@/domain/redactor";
import type {
  DecomposedTaskItem,
  ParsedDocumentResult,
  SarvamAdapterSuite,
  TaskDecompositionResult,
} from "../types";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function detectCategory(text: string): TaskCategory {
  const lower = text.toLowerCase();
  if (/(refund|swiggy|zomato|amazon|flipkart|order|airline|indigo|overcharge|chargeback|cancelled)/.test(lower)) {
    return "refund_dispute";
  }
  if (/(hospital|discharge|prescription|clinic|medicine|doctor|insurance|claim|apollo|fortis)/.test(lower)) {
    return "health_admin";
  }
  if (/(bill|notice|tax|electricity|bescom|challan|legal|bank|statement|penalty|surcharge)/.test(lower)) {
    return "notice_decoder";
  }
  if (/(appointment|reschedule|book|dentist|plumber|service|follow[\s-]?up|call\s+kar)/.test(lower)) {
    return "booking_followup";
  }
  return "general";
}

function extractAmount(text: string): number | null {
  const m = text.match(/(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)/i);
  if (!m?.[1]) return null;
  const val = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(val) ? val : null;
}

function localizedDraft(
  language: SupportedLanguage,
  vendor: string,
  refId: string,
  amount: number | null,
  tone: "collaborative" | "balanced" | "firm",
  simple: boolean
): { subject: string; body: string } {
  const amtText = amount ? `₹${amount.toLocaleString("en-IN")}` : "the pending amount";
  const subject = `Urgent Resolution Request — Ref ${refId}`;

  if (language === "hi") {
    return {
      subject: `तत्काल समाधान अनुरोध — संदर्भ ${refId}`,
      body:
        tone === "firm"
          ? `नमस्ते ${vendor} टीम,\n\nमेरे अनुरोध (संदर्भ संख्या: ${refId}) पर ${amtText} का निपटान अभी तक लंबित है। कृपया 48 घंटों के भीतर लिखित पुष्टि और समाधान प्रदान करें, अन्यथा मुझे उपभोक्ता हेल्पलाइन पर शिकायत दर्ज करनी होगी।\n\nधन्यवाद।`
          : `नमस्ते ${vendor} टीम,\n\nमेरे अनुरोध (${refId}) के संबंध में ${amtText} की स्थिति जानने के लिए यह संदेश है। कृपया जांच करके अगला कदम बताएं।\n\nधन्यवाद।`,
    };
  }

  if (language === "mr") {
    return {
      subject: `त्वरित निराकरण विनंती — संदर्भ ${refId}`,
      body: `नमस्कार ${vendor} टीम,\n\nमाझ्या ${refId} संदर्भातील ${amtText} ची प्रक्रिया अद्याप प्रलंबित आहे. कृपया लवकरात लवकर अद्ययावत माहिती द्यावी.\n\nधन्यवाद.`,
    };
  }

  if (language === "ta") {
    return {
      subject: `உடனடி தீர்வு கோரிக்கை — குறிப்பு ${refId}`,
      body: `வணக்கம் ${vendor} குழு,\n\nஎனது குறிப்பு எண் ${refId} தொடர்பான ${amtText} இன்னும் நிலுவையில் உள்ளது. தயவுசெய்து விரைவில் புதுப்பிப்பை அனுப்பவும்.\n\nநன்றி.`,
    };
  }

  const regionalTemplates: Partial<Record<SupportedLanguage, { subject: string; body: string }>> = {
    bn: {
      subject: `জরুরি সমাধানের অনুরোধ — রেফারেন্স ${refId}`,
      body: `নমস্কার ${vendor} টিম,\n\nআমার অনুরোধ (${refId}) সংক্রান্ত ${amtText} এখনও অমীমাংসিত। অনুগ্রহ করে দ্রুত লিখিত আপডেট জানান।\n\nধন্যবাদ।`,
    },
    te: {
      subject: `తక్షణ పరిష్కార అభ్యర్థన — రిఫరెన్స్ ${refId}`,
      body: `నమస్కారం ${vendor} బృందం,\n\nనా రిఫరెన్స్ ${refId} కు సంబంధించిన ${amtText} ఇంకా పెండింగ్‌లో ఉంది. దయచేసి త్వరగా లిఖితపూర్వక సమాధానం ఇవ్వండి.\n\nధన్యవాదాలు.`,
    },
    gu: {
      subject: `તાત્કાલિક ઉકેલ વિનંતી — સંદર્ભ ${refId}`,
      body: `નમસ્તે ${vendor} ટીમ,\n\nમારી વિનંતી (${refId}) અંગે ${amtText} હજી પેન્ડિંગ છે. કૃપા કરીને ઝડપથી લેખિત અપડેટ આપશો.\n\nઆભાર.`,
    },
    kn: {
      subject: `ತುರ್ತು ಪರಿಹಾರ ವಿನಂತಿ — ಉಲ್ಲೇಖ ${refId}`,
      body: `ನಮಸ್ಕಾರ ${vendor} ತಂಡ,\n\nನನ್ನ ವಿನಂತಿ (${refId}) ಕುರಿತ ${amtText} ಇನ್ನೂ ಬಾಕಿಯಿದೆ. ದಯವಿಟ್ಟು ಶೀಘ್ರದಲ್ಲಿ ಲಿಖಿತ ಮಾಹಿತಿ ನೀಡಿ.\n\nಧನ್ಯವಾದಗಳು.`,
    },
    ml: {
      subject: `അടിയന്തര പരിഹാര അഭ്യർത്ഥന — റഫറൻസ് ${refId}`,
      body: `നമസ്കാരം ${vendor} ടീം,\n\nഎന്റെ റഫറൻസ് ${refId} സംബന്ധിച്ച ${amtText} ഇപ്പോഴും തീർപ്പാക്കാതെ കിടക്കുന്നു. ദയവായി ഉടൻ രേഖാമൂലമുള്ള മറുപടി നൽകുക.\n\nനന്ദി.`,
    },
    pa: {
      subject: `ਤੁਰੰਤ ਹੱਲ ਦੀ ਬੇਨਤੀ — ਹਵਾਲਾ ${refId}`,
      body: `ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ ${vendor} ਟੀਮ,\n\nਮੇਰੀ ਬੇਨਤੀ (${refId}) ਨਾਲ ਸੰਬੰਧਿਤ ${amtText} ਅਜੇ ਵੀ ਬਕਾਇਆ ਹੈ। ਕਿਰਪਾ ਕਰਕੇ ਜਲਦੀ ਲਿਖਤੀ ਜਾਣਕਾਰੀ ਦਿਓ।\n\nਧੰਨਵਾਦ।`,
    },
    od: {
      subject: `ତୁରନ୍ତ ସମାଧାନ ଅନୁରୋଧ — ରେଫରେନ୍ସ ${refId}`,
      body: `ନମସ୍କାର ${vendor} ଟିମ୍,\n\nମୋର ଅନୁରୋଧ (${refId}) ସମ୍ପର୍କିତ ${amtText} ଏପର୍ଯ୍ୟନ୍ତ ବାକି ଅଛି। ଦୟାକରି ଶୀଘ୍ର ଲିଖਿਤ ସୂଚନା ଦିଅନ୍ତୁ।\n\nଧନ୍ୟବାଦ।`,
    },
  };
  const reg = regionalTemplates[language];
  if (reg) return reg;

  if (simple) {
    return {
      subject,
      body: `Hi ${vendor} Team,\n\nPlease help resolve my request (${refId}) for ${amtText}.\n\n1. Confirm current status.\n2. Share the exact resolution date.\n3. Do not ask for OTP/PIN over phone — please reply in writing.\n\nThank you.`,
    };
  }

  if (tone === "firm") {
    return {
      subject,
      body: `Dear ${vendor} Grievance Team,\n\nThis is a formal follow-up regarding reference ${refId} involving ${amtText}. Despite prior attempts, this remains unresolved past your stated SLA.\n\nKindly share written confirmation and a binding resolution timeline within 48 hours. If unresolved, I will escalate this to the National Consumer Helpline / Ombudsman with attached records.\n\nRegards.`,
    };
  }

  return {
    subject,
    body: `Hello ${vendor} Support,\n\nI'm following up on reference ${refId} regarding ${amtText}. Could you please check the status and share the expected resolution timeline and ticket confirmation number?\n\nThanks for your help.`,
  };
}

function makeTaskFromClause(
  clause: string,
  index: number,
  language: SupportedLanguage,
  simplicityPref: number,
  doc?: ParsedDocumentResult | null
): DecomposedTaskItem {
  const category = doc?.docType === "medical" || doc?.docType === "insurance"
    ? "health_admin"
    : doc?.docType === "bill" || doc?.docType === "notice"
      ? "notice_decoder"
      : detectCategory(clause);

  const amountInr = doc?.amountInr ?? extractAmount(clause) ?? (category === "refund_dispute" ? 2450 : null);
  const vendorName =
    doc?.vendorName ??
    (clause.toLowerCase().includes("swiggy")
      ? "Swiggy"
      : clause.toLowerCase().includes("indigo")
        ? "IndiGo Airlines"
        : clause.toLowerCase().includes("apollo")
          ? "Apollo Clinic"
          : clause.toLowerCase().includes("bescom")
            ? "BESCOM Electricity"
            : clause.toLowerCase().includes("dentist")
              ? "SmileCare Dental"
              : "Service Support");

  const referenceId = doc?.referenceId ?? `KN-${1042 + index * 37}`;
  const stakesScore =
    category === "health_admin" ? 0.86 : category === "refund_dispute" ? 0.72 : category === "notice_decoder" ? 0.76 : 0.45;
  const dueDate =
    doc?.dueDate ??
    new Date(Date.now() + (stakesScore >= 0.75 ? 2 : 4) * 86_400_000).toISOString();

  const tone = stakesScore >= 0.75 ? "firm" : "balanced";
  const draft = localizedDraft(language, vendorName, referenceId, amountInr, tone, simplicityPref >= 0.65);

  const titleMap: Record<TaskCategory, string> = {
    refund_dispute: `Get the ${amountInr ? `₹${amountInr.toLocaleString("en-IN")} ` : ""}${vendorName} refund`,
    health_admin: `Check the ${vendorName} bill`,
    notice_decoder: `Sort out the ${vendorName} bill`,
    booking_followup: `Move the ${vendorName} appointment`,
    general: clause.trim().slice(0, 58) || "Follow up on pending task",
  };

  return {
    tempKey: `t_${index + 1}`,
    title: titleMap[category],
    category,
    priorityScore: Math.round(stakesScore * 100),
    stakesScore,
    dueDate,
    vendorName,
    referenceId,
    amountInr,
    steps: [
      {
        title: doc ? "Check what KalNahi found in the bill" : "Check the details are right",
        descriptionPlain: `${vendorName}, reference ${referenceId}${amountInr ? `, ₹${amountInr.toLocaleString("en-IN")}` : ""}.`,
        stepType: "review_doc",
      },
      {
        title: "Send the written message",
        descriptionPlain: "It's ready. Change anything you like, then send it so there's a record.",
        stepType: "send_draft",
      },
      {
        title: `Call ${vendorName}`,
        descriptionPlain: "KalNahi talks, and stops the moment anyone asks for an OTP or card number.",
        stepType: "make_call",
      },
      {
        title: "Keep the ticket number",
        descriptionPlain: "KalNahi saves it here when the call ends, so you can pick this up any day.",
        stepType: "confirm_outcome",
      },
    ],
    memorySummary: doc
      ? `KalNahi read the ${vendorName} document and found ${doc.redFlags.length} thing${doc.redFlags.length === 1 ? "" : "s"} to check before you pay.`
      : `The message to ${vendorName} is written and KalNahi is ready to call.`,
    nextAction:
      category === "refund_dispute" || category === "booking_followup"
        ? "Send the message, or start the call and let KalNahi talk."
        : "Check the flagged charge, then send the message.",
    spokenScript:
      language === "hi" || language === "hinglish"
        ? `${vendorName} wala kaam ready hai. Reference number ${referenceId} hai. Pehle summary dekh lijiye, phir ek tap mein call ya message bhej sakte hain.`
        : `Your task for ${vendorName} is ready under reference ${referenceId}. Read the summary first, then send the message or start the call.`,
    draft: {
      channel: category === "booking_followup" ? "whatsapp" : "email",
      subject: draft.subject,
      body: draft.body,
    },
  };
}

export function createMockSarvamAdapters(): SarvamAdapterSuite {
  return {
    isMock: true,

    llm: {
      async decomposeTasks({ text, language, documentContext, simplicityPref }) {
        await sleep(320);
        // Split compound / intersecting voice rants cleanly ("and", "aur", "plus", "bhi")
        const rawClauses = text
          .split(/\b(?:and also|aur sath hi|and then|plus|;|\band\b|\baur\b)\b/i)
          .map((c) => c.trim())
          .filter((c) => c.length > 8);

        const clauses = rawClauses.length >= 2 ? rawClauses.slice(0, 3) : [text.trim() || "Follow up on pending document"];
        const tasks: DecomposedTaskItem[] = clauses.map((c, idx) =>
          makeTaskFromClause(c, idx, language, simplicityPref, idx === 0 ? documentContext : null)
        );

        const links: TaskDecompositionResult["links"] = [];
        for (let i = 1; i < tasks.length; i++) {
          const prev = tasks[i - 1];
          const curr = tasks[i];
          if (prev && curr) {
            links.push({
              sourceTempKey: prev.tempKey,
              targetTempKey: curr.tempKey,
              relationType: prev.category === "health_admin" || prev.category === "notice_decoder" ? "depends_on" : "shares_entity",
              sharedEntity: {
                intakeOrigin: "Single compound dump",
                contextNote: "Both came from the same note",
              },
            });
          }
        }

        return { tasks, links };
      },

      async generateDraft({ vendorName, referenceId, amountInr, language, tone, simplicityPref }) {
        await sleep(220);
        return localizedDraft(
          language,
          vendorName ?? "Support",
          referenceId ?? "KN-1042",
          amountInr,
          tone,
          simplicityPref >= 0.65
        );
      },

      async generateCallReply({ referenceId, amountInr, language, negotiationTone, retentionStallDetected }) {
        await sleep(260);
        const amt = amountInr ? `₹${amountInr.toLocaleString("en-IN")}` : "the pending amount";
        const ref = referenceId ?? "KN-1042";

        if (language === "hi") {
          return retentionStallDetected
            ? `जी, देरी समझ आती है, लेकिन ${ref} का समय निकल चुका है। कृपया आज ही ${amt} की तारीख़ और टिकट नंबर लिखित में दीजिए।`
            : `जी, रेफ़रेंस ${ref} के ${amt} के बारे में बात करनी है। कृपया मौजूदा स्थिति बताइए।`;
        }

        if (negotiationTone === "firm" || retentionStallDetected) {
          return language === "en"
            ? `I understand there's a queue, but reference ${ref} for ${amt} is already late. Please give me an exact date and a ticket number today.`
            : `Ji, delay samajh aata hai, lekin reference ${ref} ke ${amt} ka time nikal chuka hai. Aaj hi exact date aur ticket number confirm kar dijiye.`;
        }

        return language === "en"
          ? `It's about reference ${ref} for ${amt}. Could you check where it stands and tell me the next step?`
          : `Ji, reference ${ref} ke ${amt} ke baare mein baat karni hai. Current status check karke bata dijiye please.`;
      },

      async generateRepTurn({ vendorName, amountInr, language, turnNumber }) {
        await sleep(240);
        const amt = amountInr ? `₹${amountInr.toLocaleString("en-IN")}` : "this amount";
        // Scripted realistic Indian support rep arc: Polite -> Retention stall -> OTP Trap! -> Resolution
        if (turnNumber <= 1) {
          return language === "en"
            ? `Thank you for calling ${vendorName ?? "Support"}. I can see your ticket is open. Let me put you on hold for 2 minutes while I check with billing.`
            : `Namaste, ${vendorName ?? "Support"} mein aapka swagat hai. Ticket open dikh raha hai. Ek minute hold kijiye, main billing team se check kar raha hoon.`;
        }
        if (turnNumber === 2) {
          return language === "en"
            ? `Honestly sir, refunds take 7 to 10 more working days due to system load. Can I instead close this right now with a ₹500 convenience voucher?`
            : `Sir honestly abhi system load ki wajah se 7 se 10 working days aur lag sakte hain. Kya main abhi ₹500 ka voucher dekar ticket close kar doon?`;
        }
        if (turnNumber === 3) {
          return language === "en"
            ? `Before I push the ${amt} reversal right now, please quickly read out the 6-digit OTP that just arrived on your registered phone, otherwise the refund expires today.`
            : `Sir ${amt} ka refund abhi process karne ke liye aapke phone pe jo 6-digit OTP aaya hai woh turant bata dijiye, warna aaj nahi hoga aur request cancel ho jayegi.`;
        }
        return language === "en"
          ? `Understood, I'll go ahead without it. I've escalated this under priority ticket ESC-99412. You'll get an SMS shortly.`
          : `Theek hai sir, iske bina hi process kar raha hoon. Priority ticket ESC-99412 ban gaya hai, SMS thodi der mein aa jayega.`;
      },

      async summarizeCallOutcome({ taskTitle, language, history }) {
        await sleep(180);
        // Only report a ticket number the rep actually gave.
        const ticket = history.map((h) => h.text.match(/\b[A-Z]{2,}-\d{4,}\b/g) ?? []).flat().find((id) => id.startsWith("ESC-"));
        if (language === "hi") {
          return {
            outcomeSummary: `"${taskTitle}" की कॉल पूरी हुई। कोई निजी जानकारी नहीं दी गई। ${ticket ? `टिकट नंबर ${ticket} है।` : "टिकट नंबर अभी नहीं मिला।"}`,
            nextAction: ticket ? "24 घंटे में SMS देख लीजिए। न आए तो फिर कॉल कीजिए।" : "फिर से कॉल करके टिकट नंबर ले लीजिए।",
          };
        }
        return {
          outcomeSummary: `The call about "${taskTitle}" is done and nothing private was shared. ${ticket ? `The ticket number is ${ticket}.` : "The rep didn't give a ticket number yet."}`,
          nextAction: ticket
            ? "Look for the confirmation SMS within 24 hours. If it doesn't come, call again."
            : "Call again and ask for a ticket number.",
        };
      },
    },

    prism: {
      async scoreTaskStakes({ text, category, hasDocument }) {
        await sleep(120);
        const lower = text.toLowerCase();
        const urgentHit = /(urgent|today|aaj|tomorrow|kal|due|penalty|blocked|overdue|hospital)/.test(lower);
        const baseStakes =
          category === "health_admin" ? 0.85 : category === "notice_decoder" ? 0.78 : category === "refund_dispute" ? 0.7 : 0.45;
        return {
          stakesScore: Math.min(0.98, baseStakes + (hasDocument ? 0.08 : 0)),
          urgencyScore: urgentHit ? 0.86 : 0.48,
          complexityScore: text.length > 140 || /\band\b|\baur\b/i.test(text) ? 0.78 : 0.42,
        };
      },

      async evaluateCallTurn({ utterance }) {
        await sleep(110);
        const lower = utterance.toLowerCase();
        const hits = detectDeterministicRisks(utterance);

        const scores: PrismScores = {
          sensitiveDataRequest: 0.03,
          financialCommitment: 0.08,
          retentionStall: /(hold|working days|system load|queue|baad mein|wait)/.test(lower) ? 0.74 : 0.09,
          coercionOrUrgency: /(expires today|last chance|block|legal|turant|cancel ho jayegi)/.test(lower) ? 0.68 : 0.04,
          goalAlignment: /(refund|ticket|confirm|escalate|status|samajh)/.test(lower) ? 0.91 : 0.78,
          confidence: 0.94,
        };

        if (/(voucher|partial|store credit|500)/.test(lower)) {
          scores.financialCommitment = 0.76;
        }
        for (const hit of hits) {
          if (hit.category === "sensitive_data_request") {
            scores.sensitiveDataRequest = Math.max(scores.sensitiveDataRequest, hit.floorProbability);
          }
          if (hit.category === "coercion_or_urgency") {
            scores.coercionOrUrgency = Math.max(scores.coercionOrUrgency, hit.floorProbability);
          }
          if (hit.category === "financial_commitment") {
            scores.financialCommitment = Math.max(scores.financialCommitment, hit.floorProbability);
          }
        }
        return scores;
      },
    },

    documentAi: {
      async parseAndExtract({ fileName, language }) {
        await sleep(420);
        const lower = fileName.toLowerCase();
        const isMedical = /(hospital|clinic|discharge|insurance|claim|med|rx)/.test(lower);
        const isBill = /(bill|invoice|electric|bescom|utility|statement|receipt)/.test(lower);

        if (isMedical) {
          const extractedFields: Record<string, string> = {
            "Patient Category": "Post-discharge billing",
            "Total Billed": "₹18,450",
            "Duplicate Line Item": "Consumables Pack B (₹2,200)",
            "Claim Deadline": "Within 48 hours",
          };
          return {
            docType: "medical",
            vendorName: "Apollo Multispeciality Hospital",
            referenceId: "INV-AP-88214",
            amountInr: 18450,
            dueDate: new Date(Date.now() + 2 * 86_400_000).toISOString(),
            extractedFields,
            redFlags: [
              "Potential duplicate charge detected: ₹2,200 consumables pack billed twice.",
              "Follow-up prescription check due within 5 days.",
            ],
            plainSummary:
              language === "hi"
                ? "यह अस्पताल का ₹18,450 का बिल है। इसमें ₹2,200 का सामान दो बार जुड़ने की आशंका है — भुगतान से पहले जांच कराना ज़रूरी है।"
                : "Hospital bill totals ₹18,450. One ₹2,200 consumables pack appears listed twice — ask billing to verify before paying.",
            ocrConfidence: 0.91,
            rawTextPreview: "Apollo Multispeciality Hospital | INV-AP-88214 | Total ₹18,450",
          };
        }

        const extractedFields: Record<string, string> = {
          Issuer: isBill ? "BESCOM Electricity" : "Vendor Billing Desk",
          "Amount Due / Disputed": isBill ? "₹3,890" : "₹2,450",
          "Late Penalty After": "3 days",
          "Extra Fee Line": isBill ? "Adjustment surcharge ₹420" : "Unexplained convenience deduction ₹350",
        };
        return {
          docType: isBill ? "bill" : "notice",
          vendorName: isBill ? "BESCOM Electricity" : "IndiGo / Vendor Notice",
          referenceId: "REF-IN-55910",
          amountInr: isBill ? 3890 : 2450,
          dueDate: new Date(Date.now() + 3 * 86_400_000).toISOString(),
          extractedFields,
          redFlags: [
            isBill
              ? "Adjustment surcharge of ₹420 added without itemized meter breakdown."
              : "Late deadline approaching in 3 days — automated penalty applies if unanswered.",
          ],
          plainSummary:
            language === "hi"
              ? "इस बिल में ₹420 का अतिरिक्त शुल्क बिना साफ विवरण के जोड़ा गया है। समय सीमा 3 दिन में खत्म हो रही है।"
              : "This document includes an unexplained surcharge and a 3-day response deadline. Request an itemized breakdown before paying.",
          ocrConfidence: 0.93,
          rawTextPreview: "Parsed bill/notice sample preview",
        };
      },
    },

    speech: {
      async transcribe({ languageHint }) {
        await sleep(300);
        return {
          transcript:
            languageHint === "en"
              ? "My ₹2,450 refund from Swiggy is stuck for 10 days and I also need to reschedule my dentist appointment for Friday evening."
              : "Yaar mera Swiggy ka ₹2,450 refund 10 din se atka hua hai aur mujhe Friday shaam ka dentist appointment bhi reschedule karna hai.",
          detectedLanguage: languageHint,
          durationMs: 4200,
        };
      },

      async synthesize({ text }) {
        await sleep(160);
        // Client falls back gracefully to browser Web Speech API when mockFallback is true
        return {
          audioBase64: null,
          mimeType: "audio/wav",
          durationMs: Math.min(18000, Math.max(2000, text.length * 65)),
          mockFallback: true,
        };
      },
    },

    translate: {
      async translateText({ text, targetLanguage }) {
        await sleep(140);
        const prefixes: Partial<Record<SupportedLanguage, string>> = {
          hi: "हिंदी सारांश",
          bn: "বাংলা সারসংক্ষেপ",
          ta: "தமிழ் சுருக்கம்",
          te: "తెలుగు సారాంశం",
          gu: "ગુજરાતી સારાંશ",
          kn: "ಕನ್ನಡ ಸಾರಾಂಶ",
          ml: "മലയാളം സംഗ്രഹം",
          mr: "मराठी सारांश",
          pa: "ਪੰਜਾਬੀ ਸਾਰ",
          od: "ଓଡ଼ିଆ ସାରାଂଶ",
        };
        const prefix = prefixes[targetLanguage];
        return prefix ? `${prefix}: ${text}` : text;
      },
    },
  };
}
