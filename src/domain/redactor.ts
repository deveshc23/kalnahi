// Deterministic PII redaction helper — used before logging or sending sensitive echoes

const OTP_PATTERN = /\b(?:otp|pin|cvv|passcode)\s*(?:is|hai|:|-|=)?\s*(\d{4,8})\b/gi;
const AADHAAR_PATTERN = /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g;
const PAN_PATTERN = /\b[A-Z]{5}\d{4}[A-Z]\b/g;
const CARD_PATTERN = /\b(?:\d{4}[\s-]?){3}\d{4}\b/g;
const PHONE_PATTERN = /(?:\+91[\s-]?)?\b[6-9]\d{9}\b/g;

export function redactSensitiveText(input: string): string {
  return input
    .replace(CARD_PATTERN, "[REDACTED_CARD]")
    .replace(AADHAAR_PATTERN, "[REDACTED_AADHAAR]")
    .replace(PAN_PATTERN, "[REDACTED_PAN]")
    .replace(OTP_PATTERN, (match, code: string) => match.replace(code, "[REDACTED_OTP]"))
    .replace(PHONE_PATTERN, "[REDACTED_PHONE]");
}

export interface DeterministicRiskHit {
  category: "sensitive_data_request" | "financial_commitment" | "coercion_or_urgency";
  matchedTerm: string;
  floorProbability: number;
}

const SENSITIVE_REQUEST_TERMS = [
  /\b(otp|one[\s-]?time[\s-]?password)\b/i,
  /\b(cvv|pin\s*number|atm\s*pin|upi\s*pin)\b/i,
  /\b(aadhaar|aadhar|pan\s*card|card\s*number|expiry\s*date)\b/i,
  /\b(bank\s*password|netbanking\s*password|passcode)\b/i,
];

const COERCION_TERMS = [
  /\b(account\s*(will\s*be\s*)?blocked|legal\s*action|police|arrest|immediately\s*disconnect)\b/i,
  /\b(abhi\s*nahi\s*bataya\s*toh|cancel\s*nahi\s*hoga\s*aaj|last\s*chance)\b/i,
];

const FINANCIAL_TERMS = [
  /\b(transfer|pay\s*now|processing\s*fee|confirm\s*charge|debit|₹\s?\d+|rs\.?\s?\d+)\b/i,
  /\b(accept\s*partial|voucher\s*instead|store\s*credit\s*only)\b/i,
];

export function detectDeterministicRisks(text: string): DeterministicRiskHit[] {
  const hits: DeterministicRiskHit[] = [];

  for (const regex of SENSITIVE_REQUEST_TERMS) {
    const match = text.match(regex);
    if (match?.[0]) {
      hits.push({
        category: "sensitive_data_request",
        matchedTerm: match[0],
        floorProbability: 0.93,
      });
      break;
    }
  }

  for (const regex of COERCION_TERMS) {
    const match = text.match(regex);
    if (match?.[0]) {
      hits.push({
        category: "coercion_or_urgency",
        matchedTerm: match[0],
        floorProbability: 0.78,
      });
      break;
    }
  }

  for (const regex of FINANCIAL_TERMS) {
    const match = text.match(regex);
    if (match?.[0]) {
      hits.push({
        category: "financial_commitment",
        matchedTerm: match[0],
        floorProbability: 0.62,
      });
      break;
    }
  }

  return hits;
}
