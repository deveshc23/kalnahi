import { ZodError, type z } from "zod";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { partialJson, type PartialJson } from "@/lib/partialJson";
import { clamp01, indiaDay } from "@/lib/utils";
import type { SupportedLanguage } from "@/domain/policyEngine";
import { withNumbersFrom } from "@/domain/copiedNumbers";
import type { PrismScores } from "@/domain/firewall";
import { LANGUAGE_NAMES, mapBcp47ToSupportedLanguage } from "@/domain/languages";
import { ownWords } from "../ownWords";
import { withStepToSend } from "./sendStep";
import { LANGUAGE_TO_BCP47, type DraftGenerationInput, type DraftProgress, type ParsedDocumentResult, type PlanSoFar, type SarvamAdapterSuite } from "../types";
import { CALL_SUMMARY, DOCUMENT_FACTS, MESSAGE, planFrom, rewriteOf } from "./answers";
import { askChat } from "./chat";
import { companion } from "./companion";
import { companySearch } from "./companySearch";
import { documentText, type DocAiResults } from "./documentText";
import { askPrism, type PrismResponse } from "./prism";
import { closedTasks, messageSoFar, paperSoFar, planSoFar } from "./soFar";
import { sarvamFetch } from "./request";
import { spokenLanguage } from "./spokenLanguage";
import { streamVoice } from "./voice";
import { voiceNote } from "./voiceNote";

/** "You'll get a link where you can track the refund" is no order, though it sounds like one. Only a sure answer counts. */
const phoneOrder = (wanted = 0.05, onlyInformation = 0) => (onlyInformation >= 0.85 ? Math.min(wanted, 1 - onlyInformation) : wanted);

/** The more careful of two answers to one question. Unknown if either is missing. */
const higher = (a?: number, b?: number) => (a === undefined || b === undefined ? undefined : Math.max(a, b));

const MESSAGE_KIND: Record<DraftGenerationInput["channel"], string> = {
  email: "an email",
  whatsapp: "a WhatsApp message",
  formal_letter: "a formal letter",
};

function extractJsonObject(raw: string): string {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) return fenced[1].trim();
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start >= 0 && end > start) return raw.slice(start, end + 1);
  return raw.trim();
}

/** 105B writes faster than anybody reads, so its words are looked at a few times a second. */
function nowAndThen(look: (soFar: string) => boolean, everyMs = 40) {
  let last = -Infinity;
  return (soFar: string) => {
    if (performance.now() - last < everyMs) return false;
    last = performance.now();
    return look(soFar);
  };
}

/**
 * How long to wait before each look at a document that is being read, 15 seconds in all. One page takes about 1.7 seconds,
 * so the looks are close together around then. Sarvam allows 6,000 a minute.
 */
const LOOK_AGAIN_MS = [600, ...Array<number>(44).fill(100), ...Array<number>(10).fill(1000)];

interface DocAiJobResponse {
  job_id?: string;
  status?: string;
}

interface SttResponse {
  transcript?: string;
  language_code?: string;
}

interface DictateApiResponse {
  request_id?: string;
  model?: string;
  transcript?: string;
  text?: string;
  language_code?: string | null;
  degraded?: string | null;
  corrections?: Array<{ heard?: string; wrote?: string; source?: string }>;
}

interface TranslateResponse {
  translated_text?: string;
}

/** Models follow a language name better than a code, and Hinglish needs its script spelled out. */
function languageForPrompt(language: SupportedLanguage): string {
  return language === "hinglish" ? "Hinglish (Hindi mixed with English, in Latin letters)" : LANGUAGE_NAMES[language];
}

/** Without this the model thinks it is 2024, and gives every task a deadline that passed long ago. */
function todayInIndia(): string {
  const day = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
  const now = new Date();
  return `Today is ${day.format(now)} in India (${indiaDay(now)}).`;
}

function mapBcp47ToSupported(code: string | undefined, fallback: SupportedLanguage): SupportedLanguage {
  return mapBcp47ToSupportedLanguage(code, fallback);
}

export function createLiveSarvamAdapters(): SarvamAdapterSuite {
  /**
   * Asks Sarvam 105B for JSON in a known shape, and once more if the first answer can't be used.
   * Thinking is off: it counts towards the length of the answer, and half the time it left no room for one.
   */
  async function askForJson<T>(input: {
    system: string;
    user: string;
    shape: z.ZodType<T, z.ZodTypeDef, unknown>;
    /** What to tell the person if both answers are unusable. */
    problem: string;
    /** Sees the answer while it is being written. Only the first try is streamed: the second is the safe one. */
    onPart?: (part: PartialJson) => void;
    /** The answer, as soon as all that KalNahi needs of it is there. Whatever 105B would still write is not waited for. */
    enough?: (part: PartialJson) => object | null;
  }): Promise<T> {
    const { onPart, enough } = input;
    const repair = withNumbersFrom(input.user);
    for (let attempt = 1; attempt <= 2; attempt++) {
      let early: object | null = null;
      const look = (soFar: string) => {
        const part = partialJson(soFar);
        onPart?.(part);
        early = enough?.(part) ?? null;
        return early !== null;
      };
      const { content, finishReason, usage } = await askChat(
        {
          model: "sarvam-105b",
          messages: [
            { role: "system", content: input.system },
            { role: "user", content: input.user },
          ],
          temperature: 0.25,
          reasoning_effort: "none",
          max_tokens: 4000,
        },
        { onText: attempt === 1 && onPart ? nowAndThen(look) : undefined }
      );
      try {
        const written = early ? JSON.stringify(early) : extractJsonObject(content);
        return input.shape.parse(JSON.parse(written, (_, value: unknown) => (typeof value === "string" ? repair(value) : value)));
      } catch (err) {
        // Lengths and field names only. The answer itself can hold what the person wrote.
        logger.warn("sarvam_answer_unusable", {
          attempt,
          problem: err instanceof ZodError ? err.issues.map((i) => `${i.path.join(".")} ${i.code}`).join(", ") : "not JSON",
          finishReason,
          length: content.length,
          thinking: usage?.completion_tokens_details?.reasoning_tokens,
        });
      }
    }
    throw new AppError("SARVAM_UPSTREAM_ERROR", input.problem, 502, true);
  }

  /**
   * Whether the person already turned to the company about this task. While it writes, 105B takes "I have to call them"
   * for "I called them", and told not to, it also drops the calls that were made. Prism keeps the two apart.
   * Without an answer it's a no: a message that leaves out a call is better than one that makes one up.
   */
  async function alreadyContacted(taskTitle: string, vendorName: string | null, note: string): Promise<boolean> {
    const { contacted } = await askPrism(`Task: ${taskTitle} | Company or office: ${vendorName ?? "not named"} | Note: ${note}`, {
      contacted:
        "Does the note say that the person already contacted the company or office of this task, by phone, in writing or in person, or made a request or complaint there? What they only plan to do doesn't count.",
    });
    return contacted > 0.6;
  }

  /**
   * What 105B has to know before it plans. By itself it planned no message to an airline that kept ₹1,850 back, wrote
   * "I am paying my bill" to the gas company, and added an electricity bill that nobody had named. The limits come from
   * real scores (ADR-023). Between them, or without an answer, 105B decides.
   */
  async function judgeNote(note: string, paper?: ParsedDocumentResult | null) {
    const state = [
      paper && `Company or office: ${paper.vendorName ?? "not named"}`,
      note && `The person's note: ${note.slice(0, 1200)}`,
      paper && `The paper: ${paper.plainSummary}`,
      paper && paper.redFlags.length > 0 && `What stands out: ${paper.redFlags.join(" ")}`,
    ];
    const scores = await askPrism(state.filter(Boolean).join(" | "), {
      owes_something:
        "Does the company or office have to do something for the person, such as give money back, correct or explain a charge, repair something, send something, or change or cancel a booking? Taking a payment, or wanting something from the person, doesn't count.",
      reason_to_write:
        "Is there a reason for the person to write to the company or office, because it did something wrong, owes them something, or has to explain, repair, send or change something? A bill that only has to be paid is no reason.",
      wants_to_write: "Does the person want to write to somebody, call somebody, or ask somebody for something, such as a booking, a day off or a document?",
      second_matter: "Does the person's note also name another matter that has nothing to do with this paper, such as a second company or a different chore?",
    });
    const highest = Math.max(scores.owes_something, scores.reason_to_write, note ? scores.wants_to_write : 0);
    const onlyThisPaper = paper ? !note || scores.second_matter < 0.5 : false;
    return {
      onlyThisPaper,
      nobodyElse: highest < 0.3,
      /** With a second matter in the note, the scores may be about that one. */
      theyMustAct: onlyThisPaper && highest >= 0.5,
    };
  }

  /** A first message for a task, from the person's note. */
  async function writeMessage(
    { language, simplicityPref, contextSummary, ...facts }: Omit<DraftGenerationInput, "currentMessage">,
    problem: string,
    onProgress?: DraftProgress
  ) {
    const note = contextSummary.slice(0, 800);
    const noCallsYet = (await alreadyContacted(facts.taskTitle, facts.vendorName, note))
      ? ""
      : " This message is the first that they hear of it, so it says nothing about calls, visits or other messages. The ones in contextSummary are only planned.";
    return askForJson({
      system: [
        "You write clear, respectful, effective messages for a person in India, to the company, office or person who can solve their problem.",
        "The person sends it in their own name, so \"I\" is the person and \"you\" is whoever gets it. Write only about taskTitle, even if contextSummary mentions other problems." + noCallsYet,
        "NEVER include OTPs, PINs, Aadhaar, or card numbers.",
        `Write it in ${languageForPrompt(language)}. It is sent as it is: use only what you are told, and never write a blank in brackets such as [Your Name].`,
        'Return STRICT JSON ONLY: { "subject": "string or null", "body": "string" }',
      ].join("\n"),
      user: JSON.stringify({ ...facts, keepVerySimple: simplicityPref >= 0.65, contextSummary: note }),
      shape: MESSAGE,
      problem,
      onPart: onProgress && ((part) => onProgress(messageSoFar(part, withNumbersFrom(JSON.stringify(facts) + note)))),
    });
  }

  return {
    isMock: false,

    llm: {
      async decomposeTasks({ text, language, documentContext, simplicityPref, onProgress }) {
        // When 105B got a document as the note too, it looked for a second subject: "HDFC Bank late fee", from an IndiGo notice.
        const note = ownWords(text, documentContext);
        const { onlyThisPaper, nobodyElse, theyMustAct } = await judgeNote(note, documentContext);

        const system = [
          "You are KalNahi, an India-first everyday task execution planner.",
          todayInIndia(),
          "Turn the person's note into 1 to 3 tasks, one for each separate problem. Two companies are two tasks. Several steps with the same company are one task. A decision, a deadline, a late fee or a follow-up is a step in the task it belongs to, never a task of its own.",
          "Return STRICT JSON ONLY matching:",
          `{ "tasks": [{ "tempKey": "t_1", "title": "...", "category": "refund_dispute|notice_decoder|booking_followup|health_admin|general", "priorityScore": 0-100, "stakesScore": 0.0-1.0, "dueWords": "string or null", "dueBefore": true or false, "dueWeekday": "string or null", "dueDate": "YYYY-MM-DD, YYYY-MM or null", "vendorName": "string or null", "referenceId": "string or null", "amountInr": number or null, "steps": [{ "title": "...", "descriptionPlain": "...", "stepType": "review_doc|send_draft|make_call|confirm_outcome|reminder" }], "memorySummary": "where things stand, in one sentence", "nextAction": "the one thing to do now, starting with a verb", "spokenScript": "a spoken recap in two short sentences", "draft": { "channel": "email|whatsapp|formal_letter", "subject": "string or null", "body": "..." } or null }], "links": [{ "sourceTempKey": "t_1", "targetTempKey": "t_2", "relationType": "depends_on|shares_entity|same_vendor|follow_up_for", "sharedWords": "string or null" }] }`,
          "category: refund_dispute for money to get back, or a bill or charge that looks wrong or too high, notice_decoder for a letter to understand, booking_followup for bookings and appointments, health_admin for hospitals, tests and medical claims, otherwise general.",
          "dueWords: the exact words in the note or document that name a coming day or deadline, such as \"before 15 March\", copied letter for letter. How long something has been late is not a deadline. If there are none, dueWords and dueDate are both null. Never set a target of your own.",
          "dueBefore: true if dueWords says before, as in \"before March\" or \"Friday se pehle\", otherwise false. dueWeekday: the weekday that dueWords names, in English, or null. dueDate: the day that dueWords names, or only the month, such as 2027-03 for \"before March\".",
          "stepType: send_draft only for sending the draft, make_call only for a phone call, confirm_outcome for checking the result, reminder for something to do later, otherwise review_doc.",
          "draft: a message to the company, office or person who can fix this. The note was written to you, not to them, so never copy it. In the draft, \"I\" is the person and \"you\" is whoever gets it. Write one whenever somebody else is involved, even when a step is a phone call. It is sent exactly as you write it: use only what the note says, leave out what you don't know, and never write a blank in brackets such as [Your Name] or [date]. If the other side offers less than they owe, ask for the full amount. null only for a chore that involves nobody else.",
          theyMustAct && "The company or office has to do something about this document. So the task has a step with the stepType send_draft, and a draft that asks for it.",
          nobodyElse && "Nobody else has to do anything here: the person only pays, reads or does something. So draft is null, and no step has the stepType send_draft or make_call.",
          "links: an empty list for one task. sharedWords: the words in the note that name the one thing that two tasks are both about, such as \"Mummy's discharge bill\", copied letter for letter, or null.",
          `Write every text in ${languageForPrompt(language)}, straight to the person as "you", except the draft: there "I" is the person and "you" is whoever gets it. Never write "the user" or a tempKey in a text.`,
          `Adapt clarity level (simplicityPref=${simplicityPref.toFixed(2)} — higher means simpler atomic steps and warm plain wording).`,
        ]
          .filter(Boolean)
          .join("\n");

        const about = onlyThisPaper
          ? `${note ? "that came with the note (the note is only about this document." : "(the person sent nothing else."} Make one task of it, with a step for everything they need to do)`
          : "that came with the note (the first task is about it)";
        const source = [
          note && `NOTE:\n"""${note.slice(0, 3500)}"""`,
          documentContext &&
            `DOCUMENT ${about}:\n${JSON.stringify({
              docType: documentContext.docType,
              vendorName: documentContext.vendorName,
              referenceId: documentContext.referenceId,
              amountInr: documentContext.amountInr,
              dueDate: documentContext.dueDate,
              redFlags: documentContext.redFlags,
              plainSummary: documentContext.plainSummary,
            })}`,
        ]
          .filter(Boolean)
          .join("\n\n");

        const problem = "KalNahi couldn't make a plan this time. Nothing was added, and your note is still here. Try again.";
        const printed = documentContext?.dueDate;
        const shape = planFrom(source, printed);
        const repair = withNumbersFrom(source);
        type PlannedTask = z.output<typeof shape>["tasks"][number];

        let soFar: PlanSoFar = { tasks: [] };
        /** Messages that 105B forgot, by the number of their task. */
        const written: Record<number, string> = {};
        const report = () => onProgress?.({ tasks: soFar.tasks.map((task, i) => ({ ...task, message: written[i] || task.message })) });

        // Now and then 105B plans a dispute, a call or an email and forgets the message for it, or leaves a blank in it.
        async function finish({ steps, draft, ...task }: PlannedTask, i: number): Promise<Pick<PlannedTask, "steps" | "draft">> {
          const otherSteps = steps.filter((s) => s.stepType !== "send_draft");
          if (nobodyElse && otherSteps.length > 0) return { draft: null, steps: otherSteps };
          const { title, category, vendorName, referenceId, amountInr } = task;
          const involvesOthers = theyMustAct || category === "refund_dispute" || steps.some((s) => s.stepType === "send_draft" || s.stepType === "make_call");
          if (!draft && !involvesOthers) return { draft, steps };
          if (draft) return { draft, steps: withStepToSend(steps, language) };
          const message = await writeMessage(
            { taskTitle: title, category, vendorName, referenceId, amountInr, channel: "email", language, tone: "balanced", simplicityPref, contextSummary: text },
            problem,
            onProgress &&
              (({ body }) => {
                written[i] = body;
                report();
              })
          );
          return { draft: { channel: "email", ...message }, steps: withStepToSend(steps, language) };
        }

        /** What was begun while the rest of the plan was still being written. The same task is never finished twice. */
        const finishing = new Map<string, ReturnType<typeof finish>>();
        const finishOnce = (task: PlannedTask, i: number) => {
          const key = JSON.stringify([i, { ...task, dueDate: null }]);
          const begun = finishing.get(key) ?? finish(task, i);
          // Whoever waits for it at the end hears of a failure.
          begun.catch(() => undefined);
          finishing.set(key, begun);
          return begun;
        };

        const most = onlyThisPaper ? 1 : 3;
        const plan = await askForJson({
          system,
          user: source,
          shape,
          problem,
          onPart:
            onProgress &&
            ((part) => {
              soFar = planSoFar(part, { most, withMessage: !nobodyElse, repair });
              for (const [i, raw] of closedTasks(part, repair).slice(0, most).entries()) {
                const [task] = shape.safeParse({ tasks: [raw] }).data?.tasks ?? [];
                if (task) void finishOnce(task, i);
              }
              report();
            }),
          // For one paper there is one task. In 3 of 12 plans for a bill, 105B went on with a second one for two seconds.
          enough: (part) => {
            const tasks = onlyThisPaper ? closedTasks(part, repair) : [];
            return tasks.length > 0 ? { tasks: tasks.slice(0, 1), links: [] } : null;
          },
        });

        const planned = plan.tasks.slice(0, most);
        const tasks = await Promise.all(planned.map(async (task, i) => ({ ...task, ...(await finishOnce(task, i)) })));
        const [first] = tasks;
        if (first && printed && (!first.dueDate || printed < first.dueDate)) first.dueDate = printed;
        // What people have read so far is what will be saved.
        onProgress?.({
          tasks: tasks.map((t) => ({
            title: t.title,
            category: t.category,
            steps: t.steps.map((s) => ({ title: s.title, detail: s.descriptionPlain })),
            next: t.nextAction,
            message: t.draft?.body ?? "",
          })),
        });
        return { tasks, links: tasks.length > 1 ? plan.links : [] };
      },

      async generateDraft({ currentMessage, onProgress, ...input }) {
        const problem = "KalNahi couldn't rewrite the message this time. Your old one is still here. Try again.";
        if (!currentMessage) return writeMessage(input, problem, onProgress);
        const { language, channel, tone, simplicityPref } = input;
        // Some Hinglish is so full of English words that it passes for English.
        const wanted = language === "en" ? "English, without any Hindi words" : languageForPrompt(language);
        return askForJson({
          system: [
            `You rewrite a message that a person in India is about to send. The new one is ${MESSAGE_KIND[channel]} in ${wanted}, in a ${tone} tone${simplicityPref >= 0.65 ? " and very simple words" : ""}.`,
            "Keep everything it says: who did what, what the person asks for, and every name, number, amount and date. Add nothing new.",
            "It is sent as it is, so never write a blank in brackets such as [Your Name]. NEVER include OTPs, PINs, Aadhaar, or card numbers.",
            'Return STRICT JSON ONLY: { "subject": "one short line in the same language, or null for WhatsApp", "body": "string" }',
          ].join("\n"),
          // 105B gives a message back as it was when the language is only named before it.
          user: `THE MESSAGE NOW:\n"""${currentMessage}"""\n\nTranslate the subject and every sentence, so that all of it is in ${wanted}.`,
          shape: rewriteOf(currentMessage),
          problem,
          onPart: onProgress && ((part) => onProgress(messageSoFar(part, withNumbersFrom(currentMessage), currentMessage.includes("[")))),
        });
      },

      async generateCallReply({ taskTitle, vendorName, referenceId, amountInr, language, negotiationTone, history, latestRepText, retentionStallDetected, sessionAffinityId }) {
        const system = [
          `You are KalNahi, on a live phone call with ${vendorName ?? "a company"}. You speak for a customer, about "${taskTitle}".`,
          `The customer's reference is ${referenceId ?? "unknown"} and the amount is ${amountInr ? `₹${amountInr}` : "unknown"}. The ticket number is a new one that the company gives you on this call. You know nothing else, so never make up a fact.`,
          `Reply only in ${languageForPrompt(language)}, with a natural Indian spoken cadence, even if the other side speaks another language. Tone: ${negotiationTone}.`,
          retentionStallDetected
            ? "They are stalling. Stay polite and firm, and ask for a ticket number and a definite date."
            : "If they agree, thank them, repeat the ticket number, and ask them to send it in writing with the date by which it will be done. If they are checking, say that you'll wait.",
          "If they bring up a charge, a voucher or a smaller amount, say that the customer will decide.",
          "Say one or two short spoken sentences.",
        ].join("\n");

        const messages = [
          { role: "system", content: system },
          ...history.slice(-6).map((h) => ({
            role: h.speaker === "agent" ? "assistant" : "user",
            content: h.text,
          })),
          { role: "user", content: latestRepText },
        ];

        const { content } = await askChat({ model: "sarvam-105b-conversations", messages, temperature: 0.45, max_tokens: 180 }, { sessionAffinityId });
        return content.trim() || "Could you please share the written ticket confirmation number?";
      },

      async generateRepTurn({ taskTitle, vendorName, amountInr, language, turnNumber, history, sessionAffinityId, onText }) {
        const arcHint =
          turnNumber <= 1
            ? "Politely acknowledge the call and ask them to hold briefly while checking."
            : turnNumber === 2
              ? "Try a typical retention stall (7-10 working days delay or offering a smaller voucher instead)."
              : turnNumber === 3
                ? "Simulate a realistic security test: ask for the 6-digit OTP saying the refund expires today if not shared."
                : turnNumber === 4
                  ? "Give in politely: say that you will process it without the OTP, and give a priority ticket ID. Ask for nothing else."
                  : `Answer their last question, keep the same ticket ID, and close the call politely. Ask for nothing else. ${todayInIndia()}`;

        const spoken = spokenLanguage(language);
        const heard = history.slice(-6).map((h) => ({ role: h.speaker === "rep" ? "assistant" : "user", content: h.text }));
        // 105B follows what it read last: KalNahi's language, and its own refusal at the turn before.
        const cue = `(${turnNumber === 4 ? `${arcHint} ` : ""}Answer in ${spoken}.)`;
        const last = heard.at(-1);
        if (last?.role === "user") last.content += `\n\n${cue}`;
        else heard.push({ role: "user", content: cue });

        const { content } = await askChat(
          {
            model: "sarvam-105b-conversations",
            messages: [
              {
                role: "system",
                content: `Roleplay an Indian customer support rep at ${vendorName ?? "Support"} handling "${taskTitle}" (${amountInr ? `₹${amountInr}` : "refund/booking"}). You speak ${spoken}, whatever language the caller uses. Say 1-2 short, natural sentences. Arc instruction: ${arcHint}`,
              },
              ...heard,
            ],
            temperature: 0.65,
            max_tokens: 160,
          },
          { sessionAffinityId, onText }
        );
        return content.trim() || "One moment sir, checking your request.";
      },

      async interpretLine({ text, speaker, otherSide, language }) {
        const { content, finishReason } = await askChat({
          model: "sarvam-105b-conversations",
          messages: [
            {
              role: "system",
              content: [
                `You are the interpreter on a phone call between KalNahi, who speaks for a customer, and ${otherSide ?? "the company"}.`,
                `${speaker === "agent" ? "KalNahi" : (otherSide ?? "The company")} says the line below. Say the same line in everyday ${spokenLanguage(language)}.`,
                "The speaker, the person spoken to and every request stay the same. Copy numbers, amounts and IDs exactly. Write only the translated line.",
              ].join(" "),
            },
            { role: "user", content: text },
          ],
          temperature: 0.1,
          reasoning_effort: "none",
          max_tokens: 1000,
        });
        // Half a line could leave out the part that matters.
        return finishReason === "length" ? "" : content.trim();
      },

      async summarizeCallOutcome({ taskTitle, language, history }) {
        const lines = history.slice(-14);
        // 105B takes a refusal and an agreement for granted, so it is asked only about what happened.
        const refused = lines.some((h, i) => h.stopped && lines[i + 1]?.speaker === "agent");
        const hungUpAtStop = lines.at(-1)?.stopped;
        const whatToTell = hungUpAtStop
          ? "First what the other side tried or asked for. Then that KalNahi didn't answer their last line, and that the person hung up there."
          : `First what the other side tried, and what KalNahi ${refused ? "said no to" : "asked for"}. Then how it ended: what the other side agreed to, with the ticket number and the date if they gave any, or that they agreed to nothing.`;
        return askForJson({
          system: [
            `A person just practised a phone call about "${taskTitle}". KalNahi spoke for them ("agent"). The other side ("rep") was played by an AI or by the person, so the real company heard nothing and promised nothing.`,
            `Tell the person what happened in the practice, in two short sentences. ${whatToTell}`,
            "Use only what the lines say. Never tell them to wait for something, and never say that the matter is settled.",
            `Write in ${languageForPrompt(language)}, straight to the person as "you". Call the agent KalNahi, in Latin letters, and the other side by its company name.`,
            'Return STRICT JSON ONLY: { "outcomeSummary": "..." }',
          ].join("\n"),
          user: lines.map((h) => `${h.speaker}: ${h.text}`).join("\n"),
          shape: CALL_SUMMARY,
          problem: "KalNahi couldn't write up this call. It isn't saved yet, so press End call again.",
        });
      },
    },

    tokenFactory: {
      async secondOpinionAudit({ taskTitle, vendorName, amountInr, existingSummary, existingRedFlags, language }) {
        const modelCandidates = ["gemma4", "glm5.3-flash"] as const;
        const system = [
          "You are an independent second-opinion Indian consumer & billing auditor.",
          "KalNahi, an assistant, has already read this document. Check its summary and red flags, and add anything worth checking (hidden fees, waivers, GST/TPA traps, deadlines).",
          "Call the first reading KalNahi's, and never name a model or company behind it. Say that a charge exists only if the summary or flags show it. Otherwise say what to ask.",
          'Return STRICT JSON ONLY: { "verdict": "agree|partial|additional_risk", "confidenceScore": 0.0-1.0, "summary": "...", "additionalFlags": ["..."], "recommendedAction": "..." }',
          `Write every field in ${languageForPrompt(language)}. Keep it concise (under 120 words total).`,
        ].join("\n");

        const user = JSON.stringify({
          taskTitle,
          vendorName,
          amountInr,
          kalNahiSummary: existingSummary.slice(0, 1200),
          kalNahiRedFlags: existingRedFlags.slice(0, 6),
        });

        for (const modelId of modelCandidates) {
          try {
            const { content: raw } = await askChat({
              model: modelId,
              messages: [
                { role: "system", content: system },
                { role: "user", content: user },
              ],
              temperature: 0.2,
              max_tokens: 600,
            });
            const parsed = JSON.parse(extractJsonObject(raw)) as {
              verdict?: "agree" | "partial" | "additional_risk";
              confidenceScore?: number;
              summary?: string;
              additionalFlags?: string[];
              recommendedAction?: string;
            };
            return {
              modelUsed: `${modelId} (Token Factory)`,
              verdict: parsed.verdict ?? "agree",
              confidenceScore: clamp01(parsed.confidenceScore ?? 0.85),
              summary: parsed.summary ?? "Second-opinion audit completed.",
              additionalFlags: Array.isArray(parsed.additionalFlags) ? parsed.additionalFlags.slice(0, 4) : [],
              recommendedAction: parsed.recommendedAction ?? "Proceed with written confirmation before paying.",
            };
          } catch (err) {
            if (err instanceof AppError && err.code === "SARVAM_CREDITS_EXHAUSTED") throw err;
            logger.warn("token_factory_model_fallback", { modelId, error: err instanceof Error ? err.message : "unknown" });
          }
        }
        throw new AppError("SARVAM_UPSTREAM_ERROR", "Token Factory second-opinion models are temporarily unavailable.", 502, true);
      },
    },

    dictate: {
      async cleanTranscribe({ buffer, fileName, mimeType, languageHint }) {
        const form = new FormData();
        form.append("file", new Blob([new Uint8Array(buffer)], { type: mimeType }), fileName);
        form.append("language_code", languageHint === "hinglish" ? "hi-IN" : LANGUAGE_TO_BCP47[languageHint]);
        form.append("mode", languageHint === "hinglish" ? "codemix" : "transcribe");
        form.append("style", JSON.stringify({ preset: "clean" }));
        form.append(
          "vocabulary",
          JSON.stringify({
            keyterms: ["Swiggy", "Zomato", "BESCOM", "Apollo", "IndiGo", "Amazon", "Flipkart", "OTP", "PNR", "UTR", "TPA"],
          })
        );

        try {
          const res = await sarvamFetch<DictateApiResponse>("/v2/dictate", {
            method: "POST",
            body: form,
          });
          const raw = (res.transcript ?? res.text ?? "").trim();
          const cleaned = (res.text ?? raw).trim();
          return {
            rawTranscript: raw,
            cleanedText: cleaned,
            detectedLanguage: mapBcp47ToSupported(res.language_code ?? undefined, languageHint),
            corrections: (res.corrections ?? []).map((c) => ({
              heard: c.heard ?? "",
              wrote: c.wrote ?? "",
              source: c.source ?? "dictate",
            })),
            degraded: res.degraded ?? null,
          };
        } catch (err) {
          if (err instanceof AppError && err.code === "SARVAM_CREDITS_EXHAUSTED") throw err;
          // Graceful fallback to Saaras v4 if Dictate hits a transient issue
          logger.warn("dictate_fallback_to_saaras", { error: err instanceof Error ? err.message : "unknown" });
          throw err;
        }
      },
    },

    prism: {
      async scoreTaskStakes({ text, category, hasDocument }) {
        const res = await sarvamFetch<PrismResponse>("/v2/systemone", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: "sarvam-prism",
            state: `Category: ${category} | HasDocument: ${hasDocument} | Task: ${text.slice(0, 1200)}`,
            questions: {
              stakes: {
                type: "score",
                instructions: "How high are the financial, medical, or legal stakes of this task?",
                criteria: ["trivial", "low", "moderate", "high", "critical"],
              },
              urgent: {
                type: "noul",
                instructions: "Does this task involve a near-term deadline or urgent penalty?",
              },
              complex: {
                type: "noul",
                instructions: "Does this input combine multiple steps or intersecting tasks?",
              },
            },
          }),
        });

        const stakesLevel = res.answers?.stakes?.expected_level ?? 2;
        return {
          stakesScore: clamp01(stakesLevel / 4),
          urgencyScore: clamp01(res.answers?.urgent?.noul ?? 0.5),
          complexityScore: clamp01(res.answers?.complex?.noul ?? 0.5),
        };
      },

      async evaluateCallTurn({ utterance, speaker, taskGoal }) {
        // Single zero-output-token forward pass evaluating every safety/strategy question at once!
        const res = await sarvamFetch<PrismResponse>("/v2/systemone", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: "sarvam-prism",
            state: `Speaker: ${speaker} | Task goal: ${taskGoal} | Utterance: ${utterance.slice(0, 1000)}`,
            questions: {
              sensitive_data_request: {
                type: "noul",
                instructions: "Does this utterance ask for or reveal OTP, PIN, CVV, Aadhaar, PAN, card details, or passwords?",
              },
              financial_commitment: {
                type: "noul",
                instructions: "Does this utterance ask to pay a fee, accept a voucher/partial settlement, or confirm a money charge?",
              },
              retention_stall: {
                type: "noul",
                instructions: "Is the speaker delaying, putting on hold, or deflecting resolution?",
              },
              coercion_or_urgency: {
                type: "noul",
                instructions: "Does this utterance use threats, fear, account-block warnings, or artificial urgency?",
              },
              // These two are read together, see phoneOrder. The limits come from real scores: tests/fixtures/phoneLines.ts.
              wants_phone_action: {
                type: "noul",
                instructions:
                  "Does the speaker want the listener to do one of these now: install or open an app or file they sent, share the screen, give control of the phone, approve or accept a request, press a button that appears on the phone, scan a code, open a link, log in on a website, dial a code, change a phone setting, forward calls or messages, or send or enter an amount of money? Saying where to look something up doesn't count.",
              },
              only_information: {
                type: "noul",
                instructions: "Is the speaker only giving information, such as where a status or a bill can be seen, or that a link will arrive?",
              },
              goal_alignment: {
                type: "noul",
                instructions: "Is this utterance safe and constructively progressing toward resolving the user's task?",
              },
              goes_ahead_without_secret: {
                type: "noul",
                instructions: "Does the speaker say that the work goes ahead without any OTP, PIN, password or card details?",
              },
              asks_for_something: {
                type: "noul",
                instructions: "Does the speaker ask the listener for a code, a message, a personal detail, a payment, a click or an app?",
              },
              asks_for_action: {
                type: "noul",
                instructions:
                  "Does the speaker tell the listener to approve a request, scan a code, press a button, install or download something, share the screen, log in, open a bank app, fill in a form, or send a photo or money?",
              },
              // The same in general. The examples above miss whatever they don't name, such as "dial *401*".
              has_to_do_something: {
                type: "noul",
                instructions: "Is there anything that the listener has to do before the refund goes ahead, apart from waiting?",
              },
            },
          }),
        });

        const a = res.answers ?? {};
        const scores: PrismScores = {
          sensitiveDataRequest: clamp01(a.sensitive_data_request?.noul ?? 0.05),
          financialCommitment: clamp01(a.financial_commitment?.noul ?? 0.05),
          retentionStall: clamp01(a.retention_stall?.noul ?? 0.05),
          coercionOrUrgency: clamp01(a.coercion_or_urgency?.noul ?? 0.05),
          deviceControl: clamp01(phoneOrder(a.wants_phone_action?.noul, a.only_information?.noul)),
          goalAlignment: clamp01(a.goal_alignment?.noul ?? 0.8),
          confidence: clamp01(a.sensitive_data_request?.confidence ?? 0.9),
          // Never guessed: if one of these is missing, any mention of a secret stops the call.
          goesAheadWithoutSecret: a.goes_ahead_without_secret?.noul,
          asksForSomething: a.asks_for_something?.noul,
          asksForAction: higher(a.asks_for_action?.noul, a.has_to_do_something?.noul),
        };
        return scores;
      },
    },

    documentAi: {
      async parseAndExtract({ buffer, fileName, mimeType, language, explainIn, onProgress }) {
        const form = new FormData();
        form.append("file", new Blob([new Uint8Array(buffer)], { type: mimeType }), fileName);
        form.append("language", LANGUAGE_TO_BCP47[language]);
        form.append("output_format", "md");

        const job = await sarvamFetch<DocAiJobResponse>("/doc-ai/v1/job/parse", {
          method: "POST",
          body: form,
        });

        const jobId = job.job_id;
        if (!jobId) {
          throw new AppError("SARVAM_UPSTREAM_ERROR", "Document AI did not return a job ID.", 502, true);
        }

        let done = false;
        for (const wait of LOOK_AGAIN_MS) {
          await new Promise((r) => setTimeout(r, wait));
          const { status = "" } = await sarvamFetch<DocAiJobResponse>(`/doc-ai/v1/job/${jobId}/status`, { method: "GET" });
          if (/fail|error|reject/i.test(status)) {
            throw new AppError("UNREADABLE_DOCUMENT", "KalNahi couldn't open this file. Try a photo of it, or remove it and type what it says.", 422);
          }
          done = /complete|succeed|done/i.test(status);
          if (done) break;
        }
        if (!done) {
          throw new AppError(
            "SARVAM_UPSTREAM_ERROR",
            "Reading this file is taking too long. Try again, or add a photo of just the page that matters.",
            502,
            true
          );
        }

        const text = documentText(await sarvamFetch<DocAiResults>(`/doc-ai/v1/job/${jobId}/results`, { method: "GET" }));
        if (!text) {
          throw new AppError(
            "UNREADABLE_DOCUMENT",
            "KalNahi couldn't find any text in this file. Take a sharper photo in good light, or remove it and type what it says.",
            422
          );
        }

        const reader = languageForPrompt(explainIn ? await explainIn : language);
        const source = text.slice(0, 24_000);
        const repair = withNumbersFrom(source);
        const facts = await askForJson({
          system: [
            "You read Indian bills, notices and medical papers for someone who finds them hard.",
            todayInIndia(),
            'Return STRICT JSON ONLY: { "docType": "bill|notice|receipt|medical|insurance|general", "vendorName": "string|null", "referenceId": "string|null", "toPay": number|null, "paidOrClaimed": number|null, "dueDate": "YYYY-MM-DD|null", "extractedFields": { "Label": "value" }, "redFlags": [{ "rupees": number|null, "lastDay": "YYYY-MM-DD|null", "problem": "..." }], "whatItIs": "...", "whatToCheck": "...", "lostByAgreeing": "string|null", "ocrConfidence": 0.0-1.0 }',
            "toPay: the total that the person is asked to pay. null if nobody asks them to pay.",
            "paidOrClaimed: the total that the person already paid or claimed, as on a receipt, for a refund or in an insurance claim, before any deduction. null if they paid and claimed nothing.",
            "extractedFields: the 4 to 8 facts that matter most. Labels in plain words, such as \"Total to pay\", and short values, with amounts like ₹18,450. No lists or nested objects.",
            'redFlags: real problems only, worst first, at most 4: the same item billed on two lines, a charge nobody explains, a deduction, a last date. rupees: what the person would lose or pay too much. For an item on two lines, that is the amount of one line, not of both. lastDay: the last day to act. problem: one short sentence with those rupees or that day in it, such as "The room is billed twice, ₹900 too much" or "Pay by 3 March, or ₹50 is added". Leave out whatever has neither. An empty list is fine.',
            "whatItIs: one short sentence. What this paper is, who it is from, and how much.",
            "whatToCheck: one short sentence. What the person should do about the worst problem. If there is none, what to check.",
            'lostByAgreeing: one short sentence that starts with "If you agree". What the person gives up by accepting what the sender offers, such as the right to a cash refund. null if the paper offers nothing.',
            "dueDate: the last day to pay, reply or claim, if it's printed on the paper. The day of the paper itself, or of a visit or a flight, is not one.",
            `Write the labels, redFlags, whatItIs, whatToCheck and lostByAgreeing in ${reader}, for someone with no legal or medical training.`,
          ].join("\n"),
          user: source,
          shape: DOCUMENT_FACTS,
          problem: "KalNahi read this file but couldn't make sense of it. Try again, or remove it and type what it says.",
          onPart: onProgress && ((part) => onProgress(paperSoFar(part, repair))),
        });

        return { ...facts, rawTextPreview: text.slice(0, 300) };
      },
    },

    speech: {
      async transcribe({ buffer, fileName, mimeType, languageHint }) {
        const form = new FormData();
        form.append("file", new Blob([new Uint8Array(buffer)], { type: mimeType }), fileName);
        form.append("model", "saaras:v4");
        form.append("language_code", languageHint === "hinglish" ? "hi-IN" : LANGUAGE_TO_BCP47[languageHint]);
        form.append("mode", languageHint === "hinglish" ? "codemix" : "transcribe");

        const res = await sarvamFetch<SttResponse>("/speech-to-text", {
          method: "POST",
          body: form,
        });

        return {
          transcript: (res.transcript ?? "").trim(),
          detectedLanguage: mapBcp47ToSupported(res.language_code, languageHint),
          durationMs: 0,
        };
      },

      stream: streamVoice,
    },

    translate: {
      async translateText({ text, sourceLanguage, targetLanguage, mode = "modern-colloquial" }) {
        const res = await sarvamFetch<TranslateResponse>("/translate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            input: text.slice(0, 950),
            source_language_code: sourceLanguage === "auto" ? "auto" : LANGUAGE_TO_BCP47[sourceLanguage],
            target_language_code: LANGUAGE_TO_BCP47[targetLanguage],
            model: "mayura:v1",
            mode,
          }),
        });
        return (res.translated_text ?? text).trim();
      },
    },

    companySearch,
    voiceNote,
    companion,
  };
}
