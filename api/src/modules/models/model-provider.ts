import type {
  InferenceRegion,
  ModelPrice,
  ModelProviderId,
  ModelRole,
  ReasoningLevel,
} from '@ismou-workspace/artemis-contracts';
import type { LanguageModel, streamText, ToolSet } from 'ai';
import type { ChatTool } from '../chat/chat-tools';
import type { HostedResult } from './web-blocks';

type ProviderOptions = NonNullable<Parameters<typeof streamText>[0]['providerOptions']>;

/** A model Artemis knows of a provider: how people name it, what it does, what it costs. */
export interface KnownModel {
  id: string;
  name: string;
  role: ModelRole;
  /** The reasoning levels its API takes, lowest first. */
  reasoningLevels: readonly ReasoningLevel[];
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
  reasoningLevels: readonly ReasoningLevel[];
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
  /** The calls it ran itself are given back to it, with their results, as the history is replayed. */
  readonly replaysHostedCalls: boolean = false;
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

  /** The model to call, with this key; in `region` when the provider's inference is kept there. */
  abstract chat(apiKey: string, modelId: string, region?: InferenceRegion): LanguageModel;

  /** Where the models a region serves are listed. */
  protected modelsUrlIn(_region: InferenceRegion | undefined): string {
    return this.modelsUrl;
  }

  /** A price as the region bills it. */
  protected priceIn(price: ModelPrice, _region: InferenceRegion | undefined): ModelPrice {
    return price;
  }

  /**
   * What a request says of its reasoning, in the provider's terms (`level` is one of the model's
   * `reasoningLevels`, or `none` for a short task such as a title). By default the AI SDK's own
   * `reasoning` setting, which it maps for each provider; one that needs more overrides it.
   */
  thinking(
    level: ReasoningLevel,
    _modelId: string,
  ): { reasoning?: 'none'; providerOptions?: ProviderOptions } {
    return level === 'none' ? { reasoning: 'none' } : { providerOptions: this.effort(level) };
  }

  /** The options asking for `level` by name, for a provider the default fits. */
  protected effort(level: ReasoningLevel): ProviderOptions {
    return { [this.id]: { reasoningEffort: level } };
  }

  /** The reasoning levels of a model; none for one Artemis doesn't know. */
  reasoningLevelsOf(modelId: string): readonly ReasoningLevel[] {
    return this.known.find((model) => model.id === modelId)?.reasoningLevels ?? [];
  }

  /** The web tools the provider runs itself; none for one that has none (Melious's serve then). */
  webTools(): ChatTool[] | undefined {
    return undefined;
  }

  /** The AI SDK's tool of one the provider runs (see `webTools`). */
  hostedTool(_name: string): ToolSet[string] | undefined {
    return undefined;
  }

  /** What a tool it ran gave, as Artemis stores it. */
  hostedResult(_name: string, _callId: string, _result: unknown): HostedResult | undefined {
    return undefined;
  }

  /** The most a short answer writes, when `requested` asks for it. */
  completionTokens(requested: number): number {
    return requested;
  }

  /** What opens the provider's list of models. */
  protected listHeaders(apiKey: string): Record<string, string> {
    return { authorization: `Bearer ${apiKey}` };
  }

  /** How people name a model, whether or not Artemis knows it. */
  nameOf(modelId: string): string {
    return this.known.find((model) => model.id === modelId)?.name ?? modelId;
  }

  /**
   * The models of `known` this key reaches. When the provider's list can't be read (refused, down,
   * a key without the scope), they are all offered: the first answer then tells.
   */
  async models(
    apiKey: string,
    signal?: AbortSignal,
    region?: InferenceRegion,
  ): Promise<ModelInfo[]> {
    const reachable = await this.reachable(apiKey, signal, region);
    const listed = new Map(
      [...(reachable ?? [])].map(
        ([id, entry]) => [id, { price: this.listedPrice(entry) }] as const,
      ),
    );
    return this.known
      .filter((model) => reachable === undefined || reachable.has(model.id))
      .map(({ price, pricedOn, ...model }) => {
        const listPrice =
          listed.get(model.id)?.price ??
          (price && pricedOn ? { ...price, currency: 'USD', asOf: pricedOn } : null);
        return { ...model, price: listPrice && this.priceIn(listPrice, region) };
      });
  }

  /** The price a model's entry of the provider's list gives, when it gives one. */
  protected listedPrice(_entry: Record<string, unknown>): ModelPrice | null {
    return null;
  }

  private reachable(
    apiKey: string,
    signal?: AbortSignal,
    region?: InferenceRegion,
  ): Promise<Map<string, Record<string, unknown>> | undefined> {
    const url = this.modelsUrlIn(region);
    const listing = `${url} ${apiKey}`;
    const kept = this.listed.get(listing);
    if (kept && Date.now() - kept.at < LIST_TTL_MS) return kept.list;
    // A read that failed is tried again soon; a caller's abort must not spoil it for the others.
    const list = this.readList(url, apiKey, signal);
    this.listed.set(listing, { at: Date.now(), list });
    list.then((read) => {
      if (read === undefined) this.listed.delete(listing);
    });
    return list;
  }

  private async readList(
    url: string,
    apiKey: string,
    signal?: AbortSignal,
  ): Promise<Map<string, Record<string, unknown>> | undefined> {
    try {
      const response = await this.fetch(url, {
        headers: this.listHeaders(apiKey),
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
