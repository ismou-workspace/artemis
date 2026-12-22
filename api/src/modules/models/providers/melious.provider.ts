import { createAnthropic } from '@ai-sdk/anthropic';
import type { ModelPrice, ReasoningLevel } from '@ismou-workspace/artemis-contracts';
import { MELIOUS_API_URL } from '../../melious/melious.gateway';
import { type KnownModel, ModelProvider } from '../model-provider';

/** Melious: European hosting of open models, spoken to with the Anthropic Messages protocol. */
export class MeliousProvider extends ModelProvider {
  readonly id = 'melious';
  readonly name = 'Melious';
  override readonly signsReasoning = true;
  /** `include_meta` adds each model's prices (`_meta.pricing`, in euros per million tokens). */
  protected readonly modelsUrl = `${MELIOUS_API_URL}/v1/models?include_meta=true`;
  /** Its list gives the prices: none on record. */
  protected readonly known: readonly KnownModel[] = [
    {
      id: 'glm-5.3-flash',
      name: 'GLM 5.3 Flash',
      role: 'chat',
      reasoningLevels: ['low', 'high', 'max'],
      price: null,
    },
  ];

  /** Melious's models decide how long to reason (adaptive), at the effort asked. */
  override thinking(level: ReasoningLevel) {
    return {
      providerOptions: {
        anthropic:
          level === 'none'
            ? { thinking: { type: 'disabled' } }
            : { thinking: { type: 'adaptive' }, effort: level },
      },
    };
  }

  protected override listedPrice(entry: Record<string, unknown>): ModelPrice | null {
    const meta = entry._meta as { pricing?: Record<string, unknown> } | undefined;
    const { input_cost_per_million_eur: input, output_cost_per_million_eur: output } =
      meta?.pricing ?? {};
    const cached = meta?.pricing?.cache_read_cost_per_million_eur;
    if (typeof input !== 'number' || typeof output !== 'number') return null;
    return {
      currency: 'EUR',
      input,
      output,
      cachedInput: typeof cached === 'number' ? cached : null,
      asOf: new Date().toISOString().slice(0, 10),
    };
  }

  chat(apiKey: string, modelId: string) {
    return createAnthropic({ apiKey, baseURL: `${MELIOUS_API_URL}/v1`, fetch: this.fetch })(
      modelId,
    );
  }
}
