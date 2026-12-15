import Anthropic from '@anthropic-ai/sdk';
import type { MessageStream } from '@anthropic-ai/sdk/lib/MessageStream';
import type { MessageParam } from '@anthropic-ai/sdk/resources/messages';
import { MELIOUS_API_URL } from '../melious/melious.gateway';
import type { ChatTool } from './chat-tools';

/** The model that answers and names conversations. */
export const CHAT_MODEL = 'glm-5.3-flash';

/** `CHAT_MODEL` as people name it. */
export const CHAT_MODEL_NAME = 'GLM 5.3 Flash';

/** How much the model reasons before it answers: the middle of its levels, for every answer. */
const ANSWER_EFFORT = 'high';

/** The most an answer writes in one request, reasoning included. */
export const MAX_ANSWER_TOKENS = 64_000;
/** The most a compaction writes: a summary of a span of turns, as JSON. */
const MAX_SUMMARY_TOKENS = 12_000;

const MAX_TITLE_TOKENS = 60;

/** The most of the first message the title is made from. */
const MAX_TITLE_SOURCE_CHARACTERS = 2_000;

const TITLE_PROMPT =
  'Write a title for the conversation that starts with the message below: at most six words, in the language of the message, without quotes or final punctuation. Answer with the title only.';

/** One request of an answer: the conversation so far and what it was given from its start. */
export interface AnswerRequest {
  model: string;
  system: string;
  tools: ChatTool[];
  messages: MessageParam[];
}

export interface MeliousClientOptions {
  /** Outbound HTTP to Melious (tests). Defaults to the global `fetch`. */
  fetch?: typeof globalThis.fetch;
}

/** The Melious API, using its Anthropic-compatible Messages protocol. */
export function createMeliousClient({ fetch }: MeliousClientOptions = {}) {
  let cached: { apiKey: string; client: Anthropic } | undefined;
  const clientOf = (apiKey: string): Anthropic => {
    if (cached?.apiKey !== apiKey) {
      cached = { apiKey, client: new Anthropic({ apiKey, baseURL: MELIOUS_API_URL, fetch }) };
    }
    return cached.client;
  };

  return {
    /** Streams one request of an answer, at `ANSWER_EFFORT`. */
    stream(apiKey: string, request: AnswerRequest, signal: AbortSignal): MessageStream {
      const tools = request.tools.map(({ meliousSlug: _slug, ...tool }) => tool);
      return clientOf(apiKey).messages.stream(
        {
          model: request.model,
          max_tokens: MAX_ANSWER_TOKENS,
          system: request.system,
          tools,
          messages: request.messages,
          thinking: { type: 'adaptive' },
          output_config: { effort: ANSWER_EFFORT },
        },
        { signal },
      );
    },

    /**
     * One summary of a span of turns (`compaction`): no thinking and no tools. The compactor's
     * system prompt is its only instruction.
     */
    async summarize(
      apiKey: string,
      { system, user, signal }: { system: string; user: string; signal: AbortSignal },
    ): Promise<{ text: string; inputTokens: number; outputTokens: number }> {
      const response = await clientOf(apiKey).messages.create(
        {
          model: CHAT_MODEL,
          max_tokens: MAX_SUMMARY_TOKENS,
          thinking: { type: 'disabled' },
          system,
          messages: [{ role: 'user', content: user }],
        },
        { signal },
      );
      const text = response.content
        .flatMap((block) => (block.type === 'text' ? [block.text] : []))
        .join('');
      return {
        text,
        inputTokens: response.usage.input_tokens,
        outputTokens: response.usage.output_tokens,
      };
    },
    /** A few words naming a conversation after its first message; `undefined` when none came. */
    async title(apiKey: string, message: string, signal: AbortSignal): Promise<string | undefined> {
      const response = await clientOf(apiKey).messages.create(
        {
          model: CHAT_MODEL,
          max_tokens: MAX_TITLE_TOKENS,
          thinking: { type: 'disabled' },
          system: TITLE_PROMPT,
          messages: [{ role: 'user', content: message.slice(0, MAX_TITLE_SOURCE_CHARACTERS) }],
        },
        { signal },
      );
      const text = response.content
        .flatMap((block) => (block.type === 'text' ? [block.text] : []))
        .join(' ')
        .replace(/\s+/g, ' ')
        .replace(/^["'“«\s]+|["'”».\s]+$/g, '')
        .trim();
      return text || undefined;
    },
  };
}

export type MeliousClient = ReturnType<typeof createMeliousClient>;
