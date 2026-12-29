import { AppError } from "@/lib/errors";
import { readEvents } from "@/lib/events";
import { logger } from "@/lib/logger";
import { sarvamFetch, sarvamRead } from "./request";

interface Usage {
  completion_tokens_details?: { reasoning_tokens?: number };
  prompt_tokens_details?: { cached_tokens?: number };
}
interface ChatCompletionResponse {
  choices?: Array<{ finish_reason?: string | null; message?: { content?: string | null }; delta?: { content?: string | null } }>;
  usage?: Usage | null;
}

export interface ChatRequest {
  model: string;
  messages: Array<{ role: string; content: string }>;
  temperature: number;
  max_tokens: number;
  reasoning_effort?: "none";
}

export interface ChatAnswer {
  content: string;
  finishReason?: string;
  usage?: Usage;
}

interface Options {
  sessionAffinityId?: string;
  /**
   * Hears the answer while it is being written: always all of it so far. Without it the answer comes in one piece.
   * If it says true, that is enough, and the rest isn't waited for.
   */
  onText?: (soFar: string) => boolean | void;
}

const request = (body: object): RequestInit => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const PATH = "/v2/chat/completions";

const wholeAnswer = ({ choices, usage }: ChatCompletionResponse): ChatAnswer => ({
  content: choices?.[0]?.message?.content ?? "",
  finishReason: choices?.[0]?.finish_reason ?? undefined,
  usage: usage ?? undefined,
});

/** After this long a second try would take more patience than people have. */
const PATIENCE_MS = 10_000;

/** One question to Sarvam's chat models. If only the streaming fails, the answer comes in one piece, as it did before. */
export async function askChat(body: ChatRequest, { onText, sessionAffinityId }: Options = {}): Promise<ChatAnswer> {
  if (onText) {
    const startedAt = performance.now();
    try {
      return await streamChat(body, onText, sessionAffinityId);
    } catch (err) {
      const afterMs = Math.round(performance.now() - startedAt);
      if (!(err instanceof AppError && err.code === "SARVAM_UPSTREAM_ERROR") || afterMs > PATIENCE_MS) throw err;
      logger.warn("sarvam_stream_failed", { model: body.model, afterMs });
    }
  }
  return wholeAnswer(await sarvamFetch<ChatCompletionResponse>(PATH, request(body), { sessionAffinityId }));
}

function streamChat(body: ChatRequest, onText: NonNullable<Options["onText"]>, sessionAffinityId?: string): Promise<ChatAnswer> {
  return sarvamRead(PATH, request({ ...body, stream: true, stream_options: { include_usage: true } }), { sessionAffinityId }, async (res) => {
    // A server that doesn't stream answers in one piece.
    if (!res.body || res.headers.get("content-type")?.includes("application/json")) {
      const answer = wholeAnswer((await res.json()) as ChatCompletionResponse);
      onText(answer.content);
      return answer;
    }
    const answer: ChatAnswer = { content: "" };
    for await (const event of readEvents(res.body)) {
      if (event === "[DONE]") break;
      const { choices, usage, error } = JSON.parse(event) as ChatCompletionResponse & { error?: unknown };
      if (error) throw new Error("The stream reported an error");
      // The last event only has the usage, and no choice.
      const choice = choices?.[0];
      if (choice?.finish_reason) answer.finishReason = choice.finish_reason;
      if (usage) answer.usage = usage;
      if (choice?.delta?.content) {
        answer.content += choice.delta.content;
        if (onText(answer.content) === true) return answer;
      }
    }
    // Without a reason to finish, the connection broke off in the middle.
    if (!answer.finishReason) throw new Error("The stream broke off");
    return answer;
  });
}
