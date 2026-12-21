import type { ModelPrice, ModelProviderId, ModelRole } from '@ismou-workspace/artemis-contracts';
import type { LanguageModel, streamText } from 'ai';

type ProviderOptions = NonNullable<Parameters<typeof streamText>[0]['providerOptions']>;

/** A model Artemis knows of a provider: how people name it, what it does, what it costs. */
export interface KnownModel {
  id: string;
  name: string;
  role: ModelRole;
  /** List prices in US dollars, for a provider whose own list gives none; `null` when none is on record. */
  price: Omit<ModelPrice, 'asOf' | 'currency'> | null;
  /** When the price was written down. */
  pricedOn?: string;
}

/** A model a key reaches. */
export interface ModelInfo {
  id: string;
  name: string;
  role: ModelRole;
  price: ModelPrice | null;
}

/**
 * An outside service that runs models. A provider says which of its models Artemis offers
 * (`known`: prices and names are Artemis's, since no provider's model list gives them), which of
 * them a key reaches (`models`, from the provider's own list), and how to call one (`chat`, a
 * model of the AI SDK, which is the adapter between Artemis and every provider).
 */
export abstract class ModelProvider {
  abstract readonly id: ModelProviderId;
  abstract readonly name: string;
  /** Reasoning comes with a signature the provider checks when it is given back (Anthropic's protocol). */
  readonly signsReasoning: boolean = false;
  /** Where its models are listed (`GET <modelsUrl>`, answering `{ data: [{ id }] }`), with their prices if it gives any. */
  protected abstract readonly modelsUrl: string;
  protected abstract readonly known: readonly KnownModel[];

  protected readonly fetch: typeof globalThis.fetch;
  /** What the provider's list said for a key, kept for `LIST_TTL_MS`: it is read on the way to a first message. */
  private readonly listed = new Map<
    string,
    { at: number; list: Promise<Map<string, Record<string, unknown>> | undefined> }
  >();

  constructor(fetch: typeof globalThis.fetch = globalThis.fetch) {
    this.fetch = fetch;
  }

  /** The model to call, with this key. */
  abstract chat(apiKey: string, modelId: string): LanguageModel;

  /**
   * What a request says of its reasoning, in the provider's terms. By default the AI SDK's own
   * `reasoning` setting, which it maps for each provider; one that needs more overrides it.
   */
  thinking(level: Thinking): { reasoning?: Thinking; providerOptions?: ProviderOptions } {
    return { reasoning: level };
  }

  /** How people name a model, whether or not Artemis knows it. */
  nameOf(modelId: string): string {
    return this.known.find((model) => model.id === modelId)?.name ?? modelId;
  }

  /**
   * The models of `known` this key reaches. When the provider's list can't be read (refused, down,
   * a key without the scope), they are all offered: the first answer then tells.
   */
  async models(apiKey: string, signal?: AbortSignal): Promise<ModelInfo[]> {
    const reachable = await this.reachable(apiKey, signal);
    const listed = new Map(
      [...(reachable ?? [])].map(
        ([id, entry]) => [id, { price: this.listedPrice(entry) }] as const,
      ),
    );
    return this.known
      .filter((model) => reachable === undefined || reachable.has(model.id))
      .map(({ price, pricedOn, ...model }) => ({
        ...model,
        price:
          listed.get(model.id)?.price ??
          (price && pricedOn ? { ...price, currency: 'USD', asOf: pricedOn } : null),
      }));
  }

  /** The price a model's entry of the provider's list gives, when it gives one. */
  protected listedPrice(_entry: Record<string, unknown>): ModelPrice | null {
    return null;
  }

  private reachable(
    apiKey: string,
    signal?: AbortSignal,
  ): Promise<Map<string, Record<string, unknown>> | undefined> {
    const kept = this.listed.get(apiKey);
    if (kept && Date.now() - kept.at < LIST_TTL_MS) return kept.list;
    // A read that failed is tried again soon; a caller's abort must not spoil it for the others.
    const list = this.readList(apiKey, signal);
    this.listed.set(apiKey, { at: Date.now(), list });
    list.then((read) => {
      if (read === undefined) this.listed.delete(apiKey);
    });
    return list;
  }

  private async readList(
    apiKey: string,
    signal?: AbortSignal,
  ): Promise<Map<string, Record<string, unknown>> | undefined> {
    try {
      const response = await this.fetch(this.modelsUrl, {
        headers: { authorization: `Bearer ${apiKey}` },
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(8_000)])
          : AbortSignal.timeout(8_000),
      });
      if (!response.ok) return undefined;
      const body = (await response.json()) as { data?: Record<string, unknown>[] };
      const entries = (body.data ?? []).flatMap((entry) =>
        typeof entry.id === 'string' ? [[entry.id, entry] as const] : [],
      );
      return entries.length > 0 ? new Map(entries) : undefined;
    } catch {
      return undefined;
    }
  }
}

/** How long a provider's list of models is kept. */
const LIST_TTL_MS = 5 * 60 * 1000;

/** How much a model reasons before it writes. */
export type Thinking = 'high' | 'none';
