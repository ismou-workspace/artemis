import type { ContentBlock, MessageParam } from '@anthropic-ai/sdk/resources/messages';
import { generateText, jsonSchema, streamText, type TextStreamPart, type ToolSet, tool } from 'ai';
import type { ChatTool } from '../chat/chat-tools';
import {
  type AnswerEvent,
  type AnswerMessage,
  type AnswerStopReason,
  type AnswerStream,
  type AnswerUsage,
  ModelRequestError,
} from './answer-stream';
import { modelMessagesOf } from './engine-messages';
import type { ModelCatalog } from './model-catalog';

/** The most an answer writes in one request, reasoning included. */
export const MAX_ANSWER_TOKENS = 64_000;

/** One request of an answer: the conversation so far and what it was given from its start. */
export interface AnswerRequest {
  system: string;
  tools: ChatTool[];
  messages: MessageParam[];
}

type Parts = AsyncIterable<TextStreamPart<ToolSet>>;

function stopReasonOf(finish: string, raw: string | undefined): AnswerStopReason {
  if (raw === 'model_context_window_exceeded') return raw;
  switch (finish) {
    case 'length':
      return 'max_tokens';
    case 'tool-calls':
      return 'tool_use';
    case 'content-filter':
      return 'refusal';
    default:
      return 'end_turn';
  }
}

/** The blocks of a message, written as the AI SDK's parts of the request come. */
export class ModelStream implements AnswerStream {
  private readonly blocks: ContentBlock[] = [];
  private readonly open = new Map<string, number>();
  private readonly events: AsyncGenerator<AnswerEvent, void>;
  private stop: AnswerStopReason = 'end_turn';
  private usage: AnswerUsage = {
    input_tokens: 0,
    output_tokens: 0,
    cache_read_input_tokens: 0,
    cache_creation_input_tokens: 0,
  };
  private done = false;
  /** A block whose end is held back: the next one may be its continuation (see `merge`). */
  private pendingStop: number | undefined;

  private readonly provider: string;
  private readonly signal: AbortSignal;
  /**
   * Some providers close and reopen a text or reasoning block at each switch of what they say (Mistral,
   * OpenAI's summaries): they are one block here, so the client draws one, not a row of fragments.
   * Not when reasoning is signed (Anthropic's): each block is checked as it came.
   */
  private readonly merge: boolean;

  constructor(parts: Parts, provider: string, signal: AbortSignal, merge: boolean) {
    this.provider = provider;
    this.signal = signal;
    this.merge = merge;
    this.events = this.read(parts);
  }

  get currentMessage() {
    return { content: this.blocks };
  }

  [Symbol.asyncIterator]() {
    return this.events;
  }

  async finalMessage(): Promise<AnswerMessage> {
    // Whatever was not read is read now: the message is whole once the request ended.
    for await (const _ of this.events);
    if (!this.done) throw new Error('The request ended without a message.');
    return { content: this.blocks, stop_reason: this.stop, usage: this.usage };
  }

  private start(key: string, block: ContentBlock): AnswerEvent {
    this.blocks.push(block);
    this.open.set(key, this.blocks.length - 1);
    return { type: 'content_block_start', index: this.blocks.length - 1, content_block: block };
  }

  private async *read(parts: Parts): AsyncGenerator<AnswerEvent, void> {
    try {
      for await (const part of parts) yield* this.handle(part);
      yield* this.settle();
    } catch (error) {
      throw ModelRequestError.of(this.provider, error) ?? error;
    }
    this.done = true;
  }

  /** Ends the block held open, unless `part` goes on with it. */
  private *settle(part?: TextStreamPart<ToolSet>): Generator<AnswerEvent> {
    const index = this.pendingStop;
    if (index === undefined) return;
    const type = this.blocks[index]?.type;
    const goesOn =
      (part?.type === 'text-start' && type === 'text') ||
      (part?.type === 'reasoning-start' && type === 'thinking');
    if (goesOn) return;
    this.pendingStop = undefined;
    yield { type: 'content_block_stop', index };
  }

  /** A block ends now, or once the next part shows it doesn't go on. */
  private *end(index: number): Generator<AnswerEvent> {
    if (this.merge) this.pendingStop = index;
    else yield { type: 'content_block_stop', index };
  }

  /** Takes up the block held open as the one a start goes on with, if it does. */
  private resume(key: string): boolean {
    if (this.pendingStop === undefined) return false;
    this.open.set(key, this.pendingStop);
    this.pendingStop = undefined;
    return true;
  }

  private *handle(part: TextStreamPart<ToolSet>): Generator<AnswerEvent> {
    yield* this.settle(part);
    switch (part.type) {
      case 'text-start':
        if (!this.resume(`text:${part.id}`)) {
          yield this.start(`text:${part.id}`, { type: 'text', text: '', citations: null });
        }
        break;
      case 'text-delta': {
        const index = this.open.get(`text:${part.id}`);
        const block = index === undefined ? undefined : this.blocks[index];
        // An empty delta changes nothing: it would only draw the message again.
        if (index === undefined || block?.type !== 'text' || part.text === '') break;
        block.text += part.text;
        yield {
          type: 'content_block_delta',
          index,
          delta: { type: 'text_delta', text: part.text },
        };
        break;
      }
      case 'reasoning-start':
        if (!this.resume(`reasoning:${part.id}`)) {
          yield this.start(`reasoning:${part.id}`, {
            type: 'thinking',
            thinking: '',
            signature: '',
          });
        }
        break;
      case 'reasoning-delta':
      case 'reasoning-end': {
        const index = this.open.get(`reasoning:${part.id}`);
        const block = index === undefined ? undefined : this.blocks[index];
        if (index === undefined || block?.type !== 'thinking') break;
        const anthropic = part.providerMetadata?.anthropic;
        if (typeof anthropic?.signature === 'string') block.signature = anthropic.signature;
        if (part.type === 'reasoning-delta') {
          block.thinking += part.text;
          // The signature comes as an empty delta: nothing to show, so nothing to draw again.
          if (part.text === '') break;
          yield {
            type: 'content_block_delta',
            index,
            delta: { type: 'thinking_delta', thinking: part.text },
          };
        } else {
          if (typeof anthropic?.redactedData === 'string') {
            this.blocks[index] = { type: 'redacted_thinking', data: anthropic.redactedData };
          }
          yield* this.end(index);
        }
        break;
      }
      case 'text-end': {
        const index = this.open.get(`text:${part.id}`);
        if (index !== undefined) yield* this.end(index);
        break;
      }
      case 'tool-input-start':
        yield this.start(`tool:${part.id}`, {
          type: 'tool_use',
          id: part.id,
          name: part.toolName,
          input: {},
          caller: { type: 'direct' },
        });
        break;
      case 'tool-call': {
        const input = part.invalid ? {} : part.input;
        let index = this.open.get(`tool:${part.toolCallId}`);
        if (index === undefined) {
          yield this.start(`tool:${part.toolCallId}`, {
            type: 'tool_use',
            id: part.toolCallId,
            name: part.toolName,
            input,
            caller: { type: 'direct' },
          });
          index = this.blocks.length - 1;
        }
        const block = this.blocks[index];
        if (block?.type === 'tool_use') block.input = input;
        yield { type: 'content_block_stop', index };
        break;
      }
      case 'source': {
        // A page the text cites: the citation of the text block it comes in.
        if (part.sourceType !== 'url') break;
        const block = this.blocks.findLast((candidate) => candidate.type === 'text');
        if (block?.type !== 'text') break;
        block.citations = [
          ...(block.citations ?? []),
          {
            type: 'web_search_result_location',
            url: part.url,
            title: part.title ?? null,
            cited_text: '',
            encrypted_index: '',
          },
        ];
        break;
      }
      case 'finish-step': {
        const { inputTokens, outputTokens, inputTokenDetails } = part.usage;
        this.usage = {
          input_tokens: inputTokenDetails.noCacheTokens ?? inputTokens ?? 0,
          output_tokens: outputTokens ?? 0,
          cache_read_input_tokens: inputTokenDetails.cacheReadTokens ?? 0,
          cache_creation_input_tokens: inputTokenDetails.cacheWriteTokens ?? 0,
        };
        this.stop = stopReasonOf(part.finishReason, part.rawFinishReason);
        break;
      }
      case 'error':
        throw part.error;
      case 'abort':
        throw this.signal.reason ?? new DOMException('The request was aborted.', 'AbortError');
      default:
        break;
    }
  }
}

function toolSetOf(tools: readonly ChatTool[]): ToolSet {
  return Object.fromEntries(
    tools.map((definition) => [
      definition.name,
      // No `execute`: Artemis runs the calls itself, between requests.
      tool({
        description: definition.description,
        inputSchema: jsonSchema(definition.input_schema as Parameters<typeof jsonSchema>[0]),
      }),
    ]),
  );
}

export interface CompletionRequest {
  system: string;
  user: string;
  maxTokens: number;
  signal: AbortSignal;
}

/**
 * Talks to the models, whichever provider's: the AI SDK is the adapter. What goes out is the
 * conversation as Artemis stores it; what comes back is that shape again, block by block.
 */
export function createLanguageEngine({ models }: { models: ModelCatalog }) {
  return {
    /** Streams one request of an answer, at the highest reasoning. `ref` is the conversation's model. */
    stream(ref: string | null, request: AnswerRequest, signal: AbortSignal): AnswerStream {
      const model = models.resolve(ref);
      const result = streamText({
        model: model.provider.chat(model.apiKey, model.modelId),
        system: request.system,
        messages: modelMessagesOf(request.messages, { reasoning: model.provider.signsReasoning }),
        tools: toolSetOf(request.tools),
        maxOutputTokens: MAX_ANSWER_TOKENS,
        abortSignal: signal,
        ...model.provider.thinking('high'),
      });
      return new ModelStream(
        result.fullStream,
        model.provider.name,
        signal,
        !model.provider.signsReasoning,
      );
    },

    /** A short text answer with no reasoning and no tools: titles, summaries. */
    async complete(
      ref: string | null,
      { system, user, maxTokens, signal }: CompletionRequest,
    ): Promise<{ text: string; inputTokens: number; outputTokens: number }> {
      const model = models.resolve(ref);
      try {
        const result = await generateText({
          model: model.provider.chat(model.apiKey, model.modelId),
          system,
          messages: [{ role: 'user', content: user }],
          maxOutputTokens: maxTokens,
          abortSignal: signal,
          ...model.provider.thinking('none'),
        });
        return {
          text: result.text,
          inputTokens: result.usage.inputTokens ?? 0,
          outputTokens: result.usage.outputTokens ?? 0,
        };
      } catch (error) {
        throw ModelRequestError.of(model.provider.name, error) ?? error;
      }
    },
  };
}

export type LanguageEngine = ReturnType<typeof createLanguageEngine>;
