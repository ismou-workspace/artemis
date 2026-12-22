import { createOpenAI } from '@ai-sdk/openai';
import { TOOL_NAMES } from '@ismou-workspace/artemis-contracts';
import type { ToolSet } from 'ai';
import type { ChatTool } from '../../chat/chat-tools';
import { providerTool } from '../../chat/provider-tool';
import { type KnownModel, ModelProvider } from '../model-provider';
import { openAiResult } from '../web-blocks';

/**
 * OpenAI: the same key also draws pictures (`OpenAiGateway`). Its own web search reads pages too;
 * what it found is not given back to it (its answer says it).
 */
export class OpenAiProvider extends ModelProvider {
  readonly id = 'openai';
  readonly name = 'OpenAI';
  protected readonly modelsUrl = 'https://api.openai.com/v1/models';
  protected readonly known: readonly KnownModel[] = [
    {
      id: 'gpt-5.6-luna',
      reasoningLevels: ['none', 'low', 'medium', 'high', 'xhigh', 'max'],
      name: 'GPT-5.6 Luna',
      role: 'chat',
      price: { input: 0.2, output: 1.2, cachedInput: 0.02 },
      pricedOn: '2026-12-21',
    },
  ];

  chat(apiKey: string, modelId: string) {
    return createOpenAI({ apiKey, fetch: this.fetch })(modelId);
  }

  override webTools(): ChatTool[] {
    return [providerTool(TOOL_NAMES.webSearch)];
  }

  override hostedTool(name: string): ToolSet[string] | undefined {
    if (name !== TOOL_NAMES.webSearch) return undefined;
    return createOpenAI({ apiKey: 'unused' }).tools.webSearch({}) as ToolSet[string];
  }

  override hostedResult(_name: string, callId: string, result: unknown) {
    return openAiResult(callId, result);
  }
}
