import { createAnthropic } from '@ai-sdk/anthropic';
import { type ReasoningLevel, TOOL_NAMES } from '@ismou-workspace/artemis-contracts';
import type { ToolSet } from 'ai';
import type { ChatTool } from '../../chat/chat-tools';
import { providerTool } from '../../chat/provider-tool';
import { type KnownModel, ModelProvider } from '../model-provider';
import { claudeResult } from '../web-blocks';

const API_URL = 'https://api.anthropic.com/v1';

const API_VERSION = '2023-06-01';

/** The most searches, and the most pages read, in one request. */
const MAX_WEB_USES = 8;

const EFFORTS: readonly ReasoningLevel[] = ['low', 'medium', 'high', 'xhigh', 'max'];

/** The one Claude whose thinking can be turned off. */
const HAIKU = 'claude-haiku-5-5';

/** Claude always thinks a little: a short answer asked of it needs the room for that too. */
const MIN_COMPLETION_TOKENS = 4_000;

/** Anthropic: Claude, which searches and reads the web itself. */
export class AnthropicProvider extends ModelProvider {
  readonly id = 'anthropic';
  readonly name = 'Anthropic';
  override readonly signsReasoning = true;
  override readonly replaysHostedCalls = true;
  protected readonly modelsUrl = `${API_URL}/models?limit=1000`;
  protected readonly known: readonly KnownModel[] = [
    {
      id: 'claude-opus-5-5',
      reasoningLevels: EFFORTS,
      name: 'Claude Opus 5.5',
      role: 'chat',
      price: { input: 4, output: 20, cachedInput: 0.2 },
      pricedOn: '2026-11-03',
    },
    {
      id: 'claude-sonnet-5-5',
      reasoningLevels: EFFORTS,
      name: 'Claude Sonnet 5.5',
      role: 'chat',
      price: { input: 2, output: 10, cachedInput: 0.1 },
      pricedOn: '2026-11-03',
    },
    {
      id: HAIKU,
      reasoningLevels: ['none', ...EFFORTS],
      name: 'Claude Haiku 5.5',
      role: 'chat',
      price: { input: 0.1, output: 0.5, cachedInput: null },
      pricedOn: '2026-11-03',
    },
    {
      id: 'claude-fable-5-2',
      reasoningLevels: EFFORTS,
      name: 'Claude Fable 5.2',
      role: 'chat',
      price: { input: 8, output: 40, cachedInput: 0.2 },
      pricedOn: '2026-11-03',
    },
  ];

  protected override listHeaders(apiKey: string): Record<string, string> {
    return { 'x-api-key': apiKey, 'anthropic-version': API_VERSION };
  }

  chat(apiKey: string, modelId: string) {
    return createAnthropic({ apiKey, baseURL: API_URL, fetch: this.fetch })(modelId);
  }

  /**
   * Adaptive thinking, shown summarized. The conversation is cached from one request to the next.
   * Thinking replayed after the history before it changed (compacted, or old tool results cleared)
   * is dropped by the API rather than refused; a request its safeguards decline goes to the model
   * Anthropic chooses.
   */
  override thinking(level: ReasoningLevel, modelId: string) {
    return {
      providerOptions: {
        anthropic:
          level === 'none'
            ? modelId === HAIKU
              ? { thinking: { type: 'disabled' }, cacheControl: { type: 'ephemeral' } }
              : { effort: 'low' }
            : {
                thinking: {
                  type: 'adaptive',
                  display: 'summarized',
                  blockBinding: { prefixMismatchBehavior: 'drop_block' },
                },
                effort: level,
                cacheControl: { type: 'ephemeral' },
                fallbacks: 'default',
              },
      },
    };
  }

  override completionTokens(requested: number): number {
    return Math.max(requested, MIN_COMPLETION_TOKENS);
  }

  override webTools(): ChatTool[] {
    return [providerTool(TOOL_NAMES.webSearch), providerTool(TOOL_NAMES.webFetch)];
  }

  override hostedResult(name: string, callId: string, result: unknown) {
    return claudeResult(name, callId, result);
  }

  override hostedTool(name: string): ToolSet[string] | undefined {
    const { tools } = createAnthropic({ apiKey: 'unused' });
    if (name === TOOL_NAMES.webSearch)
      return tools.webSearch_20250305({ maxUses: MAX_WEB_USES }) as ToolSet[string];
    if (name === TOOL_NAMES.webFetch)
      return tools.webFetch_20250910({ maxUses: MAX_WEB_USES }) as ToolSet[string];
    return undefined;
  }
}
