import type { ContentBlock } from '@anthropic-ai/sdk/resources/messages';
import { APICallError } from 'ai';

/*
 * What an answer is written from: the blocks of the Messages protocol, which Artemis stores as the
 * model wrote them. The AI SDK is the adapter between every provider and these (`LanguageEngine`).
 */

export type AnswerStopReason =
  | 'end_turn'
  | 'max_tokens'
  | 'tool_use'
  /** The provider paused its own tools: the answer goes on with another request. */
  | 'pause_turn'
  | 'refusal'
  | 'model_context_window_exceeded';

/** How long a request's prompt was, in tokens. */
export interface AnswerUsage {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens: number;
  cache_creation_input_tokens: number;
}

/** A message as the model wrote it: its blocks, why it stopped, what it cost. */
export interface AnswerMessage {
  content: ContentBlock[];
  stop_reason: AnswerStopReason;
  usage: AnswerUsage;
}

export type AnswerEvent =
  | { type: 'content_block_start'; index: number; content_block: ContentBlock }
  | {
      type: 'content_block_delta';
      index: number;
      delta: { type: 'text_delta'; text: string } | { type: 'thinking_delta'; thinking: string };
    }
  | { type: 'content_block_stop'; index: number };

/** One request of an answer, as it streams. */
export interface AnswerStream extends AsyncIterable<AnswerEvent> {
  /** What was written so far (its blocks, the last perhaps unfinished). */
  readonly currentMessage: { content: ContentBlock[] } | undefined;
  finalMessage(): Promise<AnswerMessage>;
}

/** A provider refused or failed a request: what it said (`status`) and who it was. */
export class ModelRequestError extends Error {
  readonly provider: string;
  readonly status: number | undefined;

  constructor(
    provider: string,
    status: number | undefined,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.provider = provider;
    this.status = status;
  }

  static of(provider: string, error: unknown): ModelRequestError | undefined {
    if (error instanceof ModelRequestError) return error;
    if (!APICallError.isInstance(error)) return undefined;
    return new ModelRequestError(provider, error.statusCode, error.message, { cause: error });
  }
}
