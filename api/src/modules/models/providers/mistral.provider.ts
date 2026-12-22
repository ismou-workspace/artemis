import { createMistral } from '@ai-sdk/mistral';
import {
  type InferenceRegion,
  type ModelPrice,
  REGIONAL_PRICE_FACTOR,
} from '@ismou-workspace/artemis-contracts';
import { type KnownModel, ModelProvider } from '../model-provider';

/** Mistral's API, everywhere or in one region (its regional endpoints). */
const apiUrl = (region: InferenceRegion | undefined) =>
  `https://api.${region ? `${region}.` : ''}mistral.ai/v1`;

/** Mistral AI. Its Mistral 5 models are previews (open weights, released 2026-12-17). */
export class MistralProvider extends ModelProvider {
  readonly id = 'mistral';
  readonly name = 'Mistral AI';
  protected readonly modelsUrl = `${apiUrl(undefined)}/models`;
  protected readonly known: readonly KnownModel[] = [
    {
      id: 'mistral-5-flash',
      reasoningLevels: ['low', 'high', 'max'],
      name: 'Mistral 5 Flash',
      role: 'chat',
      price: { input: 0.21, output: 0.6, cachedInput: 0.025 },
      pricedOn: '2026-12-21',
    },
    {
      id: 'mistral-5-nano',
      reasoningLevels: ['low', 'high', 'max'],
      name: 'Mistral 5 Nano',
      role: 'chat',
      price: { input: 0.105, output: 0.3, cachedInput: 0.0125 },
      pricedOn: '2026-12-21',
    },
  ];

  chat(apiKey: string, modelId: string, region?: InferenceRegion) {
    return createMistral({ apiKey, baseURL: apiUrl(region), fetch: this.fetch })(modelId);
  }

  protected override modelsUrlIn(region: InferenceRegion | undefined): string {
    return `${apiUrl(region)}/models`;
  }

  protected override priceIn(price: ModelPrice, region: InferenceRegion | undefined): ModelPrice {
    if (!region) return price;
    const billed = (amount: number) => Number((amount * REGIONAL_PRICE_FACTOR).toFixed(6));
    return {
      ...price,
      input: billed(price.input),
      output: billed(price.output),
      cachedInput: price.cachedInput === null ? null : billed(price.cachedInput),
    };
  }
}
