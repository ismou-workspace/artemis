import Anthropic from '@anthropic-ai/sdk';
import type { MessageStream } from '@anthropic-ai/sdk/lib/MessageStream';
import type { MessageParam, Tool } from '@anthropic-ai/sdk/resources/messages';
import type { EffortLevel } from '@ismou-workspace/artemis-contracts';

/**
 * The model that answers: one for every conversation, so Claude's earlier reasoning always holds
 * (it is tied to the model that wrote it). How much it thinks is the answer's effort.
 */
export const CHAT_MODEL = 'claude-opus-5-5';

/** The most an answer writes in one request, reasoning included. */
const MAX_ANSWER_TOKENS = 64_000;

/** The model that names conversations: quick, and enough for a few words. */
const TITLE_MODEL = 'claude-haiku-5-5';

const MAX_TITLE_TOKENS = 60;

/** The most of the first message the title is made from. */
const MAX_TITLE_SOURCE_CHARACTERS = 2_000;

const TITLE_PROMPT =
  'Write a title for the conversation that starts with the message below: at most six words, in the language of the message, without quotes or final punctuation. Answer with the title only.';

/** One request of an answer: the conversation so far, with what it was given from its start. */
export interface AnswerRequest {
  model: string;
  /** How much Claude thinks before it answers. */
  effort: EffortLevel;
  system: string;
  tools: Tool[];
  messages: MessageParam[];
}

export interface AnthropicClientOptions {
  /** Outbound HTTP to the Claude API (tests). Defaults to the global `fetch`. */
  fetch?: typeof globalThis.fetch;
}

/** Claude, through the Anthropic API, with the key administrators set. */
export function createAnthropicClient({ fetch }: AnthropicClientOptions = {}) {
  let cached: { apiKey: string; client: Anthropic } | undefined;
  const clientOf = (apiKey: string): Anthropic => {
    if (cached?.apiKey !== apiKey) cached = { apiKey, client: new Anthropic({ apiKey, fetch }) };
    return cached.client;
  };

  return {
    /**
     * Streams one request of an answer. Claude reasons as much as its effort says, and shows a
     * summary of it; the conversation is cached from one request to the next.
     */
    stream(apiKey: string, request: AnswerRequest, signal: AbortSignal): MessageStream {
      return clientOf(apiKey).messages.stream(
        {
          model: request.model,
          max_tokens: MAX_ANSWER_TOKENS,
          system: request.system,
          tools: request.tools,
          messages: request.messages,
          thinking: { type: 'adaptive', display: 'summarized' },
          output_config: { effort: request.effort },
          cache_control: { type: 'ephemeral' },
        },
        { signal },
      );
    },

    /** A few words naming a conversation after its first message; `undefined` when none came. */
    async title(apiKey: string, message: string, signal: AbortSignal): Promise<string | undefined> {
      const response = await clientOf(apiKey).messages.create(
        {
          model: TITLE_MODEL,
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

export type AnthropicClient = ReturnType<typeof createAnthropicClient>;
