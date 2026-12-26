import type { SupportedLanguage, TaskCategory } from "@/domain/policyEngine";
import { formatInr } from "@/lib/utils";

interface DraftFacts {
  language: SupportedLanguage;
  category: TaskCategory;
  vendorName: string | null;
  referenceId: string | null;
  amountInr: number | null;
  tone: "collaborative" | "balanced" | "firm";
  /** Keep it to the bare questions. */
  simple: boolean;
}

interface WrittenDraft {
  subject: string;
  body: string;
}

/** Messages for the simulation. They use only facts from the task and leave out whatever is missing. */
export function writeDraft(facts: DraftFacts): WrittenDraft {
  return facts.category === "booking_followup" ? appointment(facts) : dispute(facts);
}

function appointment({ language, vendorName, referenceId }: DraftFacts): WrittenDraft {
  const ref = referenceId ? ` (${referenceId})` : "";
  const to = vendorName ? ` ${vendorName}` : "";
  const text: Record<SupportedLanguage, [subject: string, body: string]> = {
    en: ["Please move my appointment", `Hello${to},\n\nI'd like to move my appointment${ref} to Monday morning, between 10 and 11:30. Please tell me which time is free.\n\nThank you.`],
    hinglish: ["Appointment ka time badalna hai", `Namaste${to},\n\nMera appointment${ref} Monday subah 10 se 11:30 ke beech shift kar dijiye. Kaunsa time khaali hai, please bata dijiye.\n\nDhanyavaad.`],
    hi: ["अपॉइंटमेंट का समय बदलना है", `नमस्ते${to},\n\nमेरा अपॉइंटमेंट${ref} सोमवार सुबह 10 से 11:30 के बीच कर दीजिए। कौन सा समय ख़ाली है, कृपया बताइए।\n\nधन्यवाद।`],
    mr: ["अपॉइंटमेंटची वेळ बदलायची आहे", `नमस्कार${to},\n\nमाझी अपॉइंटमेंट${ref} दुसऱ्या दिवशी ठेवायची आहे. कोणती वेळ मोकळी आहे ते कृपया कळवा.\n\nधन्यवाद.`],
    bn: ["অ্যাপয়েন্টমেন্টের সময় বদলাতে চাই", `নমস্কার${to},\n\nআমার অ্যাপয়েন্টমেন্ট${ref} অন্য দিনে সরাতে চাই। কোন সময় খালি আছে, অনুগ্রহ করে জানান।\n\nধন্যবাদ।`],
    ta: ["அப்பாயின்ட்மென்ட் நேரத்தை மாற்ற வேண்டும்", `வணக்கம்${to},\n\nஎனது அப்பாயின்ட்மென்ட்டை${ref} வேறு நாளுக்கு மாற்ற வேண்டும். எந்த நேரம் காலியாக உள்ளது என்று தெரிவிக்கவும்.\n\nநன்றி.`],
    te: ["అపాయింట్‌మెంట్ సమయం మార్చాలి", `నమస్కారం${to},\n\nనా అపాయింట్‌మెంట్${ref} వేరే రోజుకు మార్చాలి. ఏ సమయం ఖాళీగా ఉందో దయచేసి తెలియజేయండి.\n\nధన్యవాదాలు.`],
    gu: ["અપોઇન્ટમેન્ટનો સમય બદલવો છે", `નમસ્તે${to},\n\nમારી અપોઇન્ટમેન્ટ${ref} બીજા દિવસે રાખવી છે. કયો સમય ખાલી છે તે કૃપા કરીને જણાવશો.\n\nઆભાર.`],
    kn: ["ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್ ಸಮಯ ಬದಲಾಯಿಸಬೇಕು", `ನಮಸ್ಕಾರ${to},\n\nನನ್ನ ಅಪಾಯಿಂಟ್‌ಮೆಂಟ್${ref} ಬೇರೆ ದಿನಕ್ಕೆ ಬದಲಾಯಿಸಬೇಕು. ಯಾವ ಸಮಯ ಖಾಲಿ ಇದೆ ಎಂದು ದಯವಿಟ್ಟು ತಿಳಿಸಿ.\n\nಧನ್ಯವಾದಗಳು.`],
    ml: ["അപ്പോയിന്റ്മെന്റ് സമയം മാറ്റണം", `നമസ്കാരം${to},\n\nഎന്റെ അപ്പോയിന്റ്മെന്റ്${ref} മറ്റൊരു ദിവസത്തേക്ക് മാറ്റണം. ഏത് സമയമാണ് ഒഴിവുള്ളതെന്ന് ദയവായി അറിയിക്കുക.\n\nനന്ദി.`],
    pa: ["ਅਪੌਇੰਟਮੈਂਟ ਦਾ ਸਮਾਂ ਬਦਲਣਾ ਹੈ", `ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ${to},\n\nਮੇਰੀ ਅਪੌਇੰਟਮੈਂਟ${ref} ਕਿਸੇ ਹੋਰ ਦਿਨ ਰੱਖਣੀ ਹੈ। ਕਿਰਪਾ ਕਰਕੇ ਦੱਸੋ ਕਿਹੜਾ ਸਮਾਂ ਖਾਲੀ ਹੈ।\n\nਧੰਨਵਾਦ।`],
    od: ["ଆପଏଣ୍ଟମେଣ୍ଟ ସମୟ ବଦଳାଇବାକୁ ଚାହୁଁଛି", `ନମସ୍କାର${to},\n\nମୋର ଆପଏଣ୍ଟମେଣ୍ଟ${ref} ଅନ୍ୟ ଦିନକୁ ବଦଳାଇବାକୁ ଚାହୁଁଛି। କେଉଁ ସମୟ ଖାଲି ଅଛି, ଦୟାକରି ଜଣାନ୍ତୁ।\n\nଧନ୍ୟବାଦ।`],
  };
  const [subject, body] = text[language];
  return { subject, body };
}

function dispute({ language, vendorName, referenceId, amountInr, tone, simple }: DraftFacts): WrittenDraft {
  const to = vendorName ? ` ${vendorName}` : "";
  const amount = amountInr ? formatInr(amountInr) : null;
  /** "ORD-1, ₹2,450", "₹2,450", or nothing. */
  const facts = [referenceId, amount].filter(Boolean).join(", ");
  const inBrackets = facts ? ` (${facts})` : "";

  if (language === "en") {
    const about = referenceId ? `reference ${referenceId}` : "my request";
    const forAmount = amount ? ` for ${amount}` : "";
    const subject = `Please resolve ${about}${amount ? ` (${amount})` : ""}`;
    if (simple) {
      return { subject, body: `Hello${to},\n\nPlease help with ${about}${forAmount}.\n\n1. Where does it stand today?\n2. On what date will it be resolved?\n\nPlease reply in writing. I won't share an OTP or PIN over the phone.\n\nThank you.` };
    }
    if (tone === "firm") {
      return { subject, body: `Hello${to},\n\nI'm writing about ${about}${forAmount}. It is still unresolved, and the time you promised has passed.\n\nPlease confirm in writing within 48 hours what you will do and by which date. If I don't hear back, I'll take this to the National Consumer Helpline with the full record.\n\nRegards.` };
    }
    return { subject, body: `Hello${to},\n\nI'm following up on ${about}${forAmount}. Could you check where it stands, and send me the expected date and a ticket number?\n\nThank you for your help.` };
  }

  if (language === "hinglish") {
    const about = referenceId ? `Reference ${referenceId}` : "Meri request";
    const subject = `Please resolve kijiye${referenceId ? `: ${referenceId}` : ""}${amount ? ` (${amount})` : ""}`;
    if (simple) {
      return { subject, body: `Namaste${to},\n\n${about}${amount ? ` (${amount})` : ""} abhi tak pending hai. Please bata dijiye:\n\n1. Abhi status kya hai?\n2. Kis date tak ho jayega?\n\nJawab likhit mein dijiyega. Phone par OTP ya PIN share nahi hoga.\n\nDhanyavaad.` };
    }
    if (tone === "firm") {
      return { subject, body: `Namaste${to},\n\n${about}${amount ? ` (${amount})` : ""} ab tak pending hai, jabki aapka diya hua time nikal chuka hai.\n\nPlease 48 ghante ke andar likhit mein exact date confirm kijiye. Jawab nahi aaya toh National Consumer Helpline par complaint darj hogi.\n\nDhanyavaad.` };
    }
    return { subject, body: `Namaste${to},\n\n${about}${amount ? ` (${amount})` : ""} ke baare mein follow-up hai. Please status check karke bata dijiye ki kab tak ho jayega, aur ticket number bhi bhej dijiye.\n\nDhanyavaad.` };
  }

  const text: Record<Exclude<SupportedLanguage, "en" | "hinglish">, [subject: string, body: string]> = {
    hi: [
      `कृपया समाधान करें${inBrackets}`,
      tone === "firm"
        ? `नमस्ते${to},\n\nमेरी रिक्वेस्ट${inBrackets} अब तक लंबित है, जबकि आपका बताया समय निकल चुका है। कृपया 48 घंटे के अंदर लिखित में पक्की तारीख़ बताइए। जवाब न मिलने पर राष्ट्रीय उपभोक्ता हेल्पलाइन में शिकायत दर्ज होगी।\n\nधन्यवाद।`
        : `नमस्ते${to},\n\nमेरी रिक्वेस्ट${inBrackets} की स्थिति जाननी है। कृपया जाँच करके बताइए कि यह कब तक हो जाएगा, और टिकट नंबर भी भेज दीजिए।\n\nधन्यवाद।`,
    ],
    mr: [`कृपया निराकरण करा${inBrackets}`, `नमस्कार${to},\n\nमाझी विनंती${inBrackets} अजून प्रलंबित आहे. कृपया लवकरात लवकर लेखी माहिती द्या.\n\nधन्यवाद.`],
    bn: [`অনুগ্রহ করে সমাধান করুন${inBrackets}`, `নমস্কার${to},\n\nআমার অনুরোধ${inBrackets} এখনও মেটেনি। অনুগ্রহ করে দ্রুত লিখিতভাবে জানান।\n\nধন্যবাদ।`],
    ta: [`தயவுசெய்து தீர்வு தரவும்${inBrackets}`, `வணக்கம்${to},\n\nஎனது கோரிக்கை${inBrackets} இன்னும் நிலுவையில் உள்ளது. தயவுசெய்து விரைவில் எழுத்துப்பூர்வமாகத் தெரிவிக்கவும்.\n\nநன்றி.`],
    te: [`దయచేసి పరిష్కరించండి${inBrackets}`, `నమస్కారం${to},\n\nనా అభ్యర్థన${inBrackets} ఇంకా పెండింగ్‌లో ఉంది. దయచేసి త్వరగా లిఖితపూర్వకంగా తెలియజేయండి.\n\nధన్యవాదాలు.`],
    gu: [`કૃપા કરીને ઉકેલ લાવો${inBrackets}`, `નમસ્તે${to},\n\nમારી વિનંતી${inBrackets} હજી બાકી છે. કૃપા કરીને જલ્દી લેખિતમાં જણાવશો.\n\nઆભાર.`],
    kn: [`ದಯವಿಟ್ಟು ಪರಿಹರಿಸಿ${inBrackets}`, `ನಮಸ್ಕಾರ${to},\n\nನನ್ನ ವಿನಂತಿ${inBrackets} ಇನ್ನೂ ಬಾಕಿ ಇದೆ. ದಯವಿಟ್ಟು ಬೇಗ ಲಿಖಿತವಾಗಿ ತಿಳಿಸಿ.\n\nಧನ್ಯವಾದಗಳು.`],
    ml: [`ദയവായി പരിഹരിക്കുക${inBrackets}`, `നമസ്കാരം${to},\n\nഎന്റെ അപേക്ഷ${inBrackets} ഇപ്പോഴും തീർപ്പായിട്ടില്ല. ദയവായി ഉടൻ രേഖാമൂലം അറിയിക്കുക.\n\nനന്ദി.`],
    pa: [`ਕਿਰਪਾ ਕਰਕੇ ਹੱਲ ਕਰੋ${inBrackets}`, `ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ${to},\n\nਮੇਰੀ ਬੇਨਤੀ${inBrackets} ਅਜੇ ਵੀ ਬਾਕੀ ਹੈ। ਕਿਰਪਾ ਕਰਕੇ ਜਲਦੀ ਲਿਖਤੀ ਰੂਪ ਵਿੱਚ ਦੱਸੋ।\n\nਧੰਨਵਾਦ।`],
    od: [`ଦୟାକରି ସମାଧାନ କରନ୍ତୁ${inBrackets}`, `ନମସ୍କାର${to},\n\nମୋର ଅନୁରୋଧ${inBrackets} ଏପର୍ଯ୍ୟନ୍ତ ବାକି ଅଛି। ଦୟାକରି ଶୀଘ୍ର ଲିଖିତ ଭାବରେ ଜଣାନ୍ତୁ।\n\nଧନ୍ୟବାଦ।`],
  };
  const [subject, body] = text[language];
  return { subject, body };
}
