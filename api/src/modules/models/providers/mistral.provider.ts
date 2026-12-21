import { createMistral } from '@ai-sdk/mistral';
import { type KnownModel, ModelProvider } from '../model-provider';

/** Mistral AI. Its Mistral 5 models are previews (open weights, released 2026-12-17). */
export class MistralProvider extends ModelProvider {
  readonly id = 'mistral';
  readonly name = 'Mistral AI';
  protected readonly modelsUrl = 'https://api.mistral.ai/v1/models';
  protected readonly known: readonly KnownModel[] = [
    {
      id: 'mistral-5-flash',
      name: 'Mistral 5 Flash',
      role: 'chat',
      price: { input: 0.21, output: 0.6, cachedInput: 0.025 },
      pricedOn: '2026-12-21',
    },
    {
      id: 'mistral-5-nano',
      name: 'Mistral 5 Nano',
      role: 'chat',
      price: { input: 0.105, output: 0.3, cachedInput: 0.0125 },
      pricedOn: '2026-12-21',
    },
  ];

  chat(apiKey: string, modelId: string) {
    return createMistral({ apiKey, fetch: this.fetch })(modelId);
  }
}
