import { createOpenAI } from '@ai-sdk/openai';
import { type KnownModel, ModelProvider } from '../model-provider';

/** OpenAI: the same key also draws pictures (`OpenAiGateway`). */
export class OpenAiProvider extends ModelProvider {
  readonly id = 'openai';
  readonly name = 'OpenAI';
  protected readonly modelsUrl = 'https://api.openai.com/v1/models';
  protected readonly known: readonly KnownModel[] = [
    {
      id: 'gpt-5.6-luna',
      name: 'GPT-5.6 Luna',
      role: 'chat',
      price: { input: 0.2, output: 1.2, cachedInput: 0.02 },
      pricedOn: '2026-12-21',
    },
  ];

  chat(apiKey: string, modelId: string) {
    return createOpenAI({ apiKey, fetch: this.fetch })(modelId);
  }
}
