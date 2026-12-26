import { formatInr } from "@/lib/utils";
import type { FirewallRiskCategory } from "./firewall";
import type { SupportedLanguage, TaskCategory } from "./policyEngine";

/**
 * Fixed lines KalNahi says itself: the opening, and the refusals that must never depend on a model.
 * Written in Hindi, English and Hinglish. For other languages this returns the Hinglish line,
 * which `fixedLine` replaces with a Mayura translation when it can.
 */
type ScriptLanguage = "hi" | "en" | "hinglish";

function scriptLanguage(language: SupportedLanguage): ScriptLanguage {
  return language === "hi" || language === "en" ? language : "hinglish";
}

export function buildGreeting(input: {
  language: SupportedLanguage;
  referenceId: string | null;
  amountInr: number | null;
}): string {
  const amount = input.amountInr ? `, ${formatInr(input.amountInr)}` : "";
  const ref = input.referenceId;

  switch (scriptLanguage(input.language)) {
    case "hi":
      return `नमस्ते, मैं KalNahi हूँ, ग्राहक की ओर से। ${ref ? `रेफ़रेंस ${ref}` : "एक पुरानी रिक्वेस्ट"}${amount} के बारे में बात करनी है। कृपया इसकी ताज़ा स्थिति बताइए।`;
    case "en":
      return `Hello, this is KalNahi, calling on behalf of a customer. It's about ${ref ? `reference ${ref}` : "an open request"}${amount}. Could you check where it stands?`;
    case "hinglish":
      return `Namaste, main KalNahi hoon, customer ki taraf se. ${ref ? `Reference ${ref}` : "Ek pending request"}${amount} ke baare mein baat karni hai. Please iska status check kar dijiye.`;
  }
}

/** "Apollo Clinic / Dr. Kulkarni" answers the phone as "Apollo Clinic". */
export function otherSideName(vendorName: string | null | undefined): string | null {
  return vendorName?.split(/\s*\/\s*/)[0]?.trim() || null;
}

/**
 * Comes before anything a practice call "settled", since nobody outside has heard it.
 * Whole sentences, because Mayura loses the meaning of anything shorter.
 */
export function buildPracticeNote(input: { language: SupportedLanguage; otherSide: string | null; answered: boolean }): string {
  const { otherSide, answered } = input;
  switch (scriptLanguage(input.language)) {
    case "hi":
      return answered
        ? `यह प्रैक्टिस कॉल थी। ${otherSide ?? "कंपनी"} तक यह बात नहीं पहुँची है।`
        : `यह प्रैक्टिस कॉल थी। ${otherSide ?? "कंपनी"} के कुछ कहने से पहले ही ख़त्म हो गई।`;
    case "en":
      return answered
        ? `This was a practice call, so ${otherSide ? `${otherSide} hasn't` : "nobody else has"} heard any of it.`
        : `This was a practice call. It ended before ${otherSide ? `${otherSide} said anything` : "anybody answered"}.`;
    case "hinglish":
      return answered
        ? `Yeh practice call thi. ${otherSide ?? "Company"} tak yeh baat nahi pahunchi hai.`
        : `Yeh practice call thi. ${otherSide ?? "Company"} ke kuch bolne se pehle hi khatam ho gayi.`;
  }
}

type RefusalKind = "secret" | "pressure" | "part_refund" | "payment";

function refusalKind(risk: FirewallRiskCategory, category: TaskCategory, amountInr: number | null): RefusalKind {
  if (risk === "financial_commitment") {
    return category === "refund_dispute" && amountInr ? "part_refund" : "payment";
  }
  return risk === "coercion_or_urgency" ? "pressure" : "secret";
}

export function buildRefusal(input: {
  language: SupportedLanguage;
  riskCategory: FirewallRiskCategory;
  taskCategory: TaskCategory;
  amountInr: number | null;
}): string {
  const amount = formatInr(input.amountInr);
  const lines: Record<RefusalKind, Record<ScriptLanguage, string>> = {
    secret: {
      hi: "नहीं। OTP, PIN या कार्ड नंबर कॉल पर नहीं मिलेगा। कृपया इसके बिना आगे बढ़िए और टिकट नंबर लिखित में भेज दीजिए।",
      en: "No. I can't share an OTP, PIN or card number on a call. Please go ahead without it and send the ticket number in writing.",
      hinglish:
        "Nahi. OTP, PIN ya card number call par nahi milega. Please iske bina process kijiye aur ticket number likhit mein bhej dijiye.",
    },
    pressure: {
      hi: "नहीं। दबाव में कोई फ़ैसला नहीं होगा। जो भी बात है, लिखित में भेजिए और टिकट नंबर दीजिए।",
      en: "No. Nothing will be decided under pressure. Please put it in writing and share the ticket number.",
      hinglish:
        "Nahi. Pressure mein koi decision nahi hoga. Jo bhi baat hai, likhit mein bhejiye aur ticket number dijiye.",
    },
    part_refund: {
      hi: `नहीं, वाउचर या आधा रिफ़ंड नहीं चाहिए। पूरे ${amount} प्रोसेस कीजिए और तारीख़ बता दीजिए।`,
      en: `No, a voucher or part refund won't settle this. Please process the full ${amount} and confirm the date.`,
      hinglish: `Nahi, voucher ya partial refund nahi chahiye. Poora ${amount} process kijiye aur date confirm kar dijiye.`,
    },
    payment: {
      hi: "नहीं, इस कॉल पर कोई भुगतान या समझौता पक्का नहीं होगा। पूरी जानकारी लिखित में भेज दीजिए, फिर जवाब मिलेगा।",
      en: "No, nothing will be paid or agreed on this call. Please send the details in writing and you'll get an answer.",
      hinglish:
        "Nahi, is call par koi payment ya settlement pakka nahi hoga. Poori detail likhit mein bhej dijiye, phir jawab milega.",
    },
  };
  return lines[refusalKind(input.riskCategory, input.taskCategory, input.amountInr)][scriptLanguage(input.language)];
}
