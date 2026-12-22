import type {
  InferenceRegion,
  ModelOption,
  ModelProviderId,
  ModelRole,
  ModelSettings,
} from '@ismou-workspace/artemis-contracts';
import { HTTPException } from 'hono/http-exception';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import type { ModelProvider } from './model-provider';
import type { ModelSelectionRepository } from './model-selection.repository';

/** The model of a conversation made before there were several providers. */
export const LEGACY_MODEL_REF = 'melious:glm-5.3-flash';

/** The provider of a model named without one. */
const LEGACY_PROVIDER: ModelProviderId = 'melious';

export interface ModelCatalogOptions {
  providers: readonly ModelProvider[];
  settings: Pick<ServiceSettingsService, 'find'>;
  selections: ModelSelectionRepository;
}

/** A model, ready to call. */
export interface ResolvedModel {
  provider: ModelProvider;
  modelId: string;
  ref: string;
  name: string;
  apiKey: string;
  /** Where its inference is kept, when an administrator chose a region. */
  region: InferenceRegion | undefined;
}

/** A model's name in a conversation: `provider:id`; an id alone (older conversations) is Melious's. */
export function refOf(provider: ModelProviderId, modelId: string): string {
  return `${provider}:${modelId}`;
}

/**
 * The models Artemis can use: those of every provider whose key an administrator set, and the one
 * chosen for each role. A conversation keeps its model from its first message on.
 */
export function createModelCatalog({ providers, settings, selections }: ModelCatalogOptions) {
  const providerOf = (id: string) => providers.find((provider) => provider.id === id);

  function parse(ref: string): { provider: ModelProvider; modelId: string } {
    const separator = ref.indexOf(':');
    const providerId = separator < 0 ? LEGACY_PROVIDER : ref.slice(0, separator);
    const modelId = separator < 0 ? ref : ref.slice(separator + 1);
    const provider = providerOf(providerId);
    if (!provider) throw new HTTPException(400, { message: `No such model: ${ref}.` });
    return { provider, modelId };
  }

  async function options(signal?: AbortSignal): Promise<ModelOption[]> {
    const lists = await Promise.all(
      providers.map(async (provider): Promise<ModelOption[]> => {
        const credentials = settings.find(provider.id);
        if (!credentials) return [];
        const models = await provider.models(credentials.key, signal, credentials.region);
        return models.map((model) => ({
          ref: refOf(provider.id, model.id),
          provider: provider.id,
          name: model.name,
          role: model.role,
          price: model.price,
        }));
      }),
    );
    return lists.flat();
  }

  /** The model of a role: the one chosen if its key still stands, else the first the keys give. */
  async function defaultRef(role: ModelRole, signal?: AbortSignal): Promise<string> {
    // The one chosen, whose key stands: no need to ask any provider what it lists.
    const selected = selections.find(role);
    if (selected) {
      const { provider, modelId } = parse(selected);
      const known = provider.nameOf(modelId) !== modelId;
      if (known && settings.find(provider.id)) return refOf(provider.id, modelId);
    }
    const available = (await options(signal)).filter((option) => option.role === role);
    const chosen = selections.find(role);
    const found = available.find((option) => option.ref === chosen) ?? available[0];
    if (!found) {
      throw new HTTPException(503, {
        message: 'Artemis has no model yet: an administrator sets a key in its settings.',
      });
    }
    return found.ref;
  }

  async function modelSettings(signal?: AbortSignal): Promise<ModelSettings> {
    return { models: await options(signal), selected: { chat: selections.find('chat') ?? null } };
  }

  return {
    options,

    settings: modelSettings,

    /** Chooses the model of a role, among those the keys give. */
    async select(role: ModelRole, ref: string): Promise<ModelSettings> {
      const option = (await options()).find((candidate) => candidate.ref === ref);
      if (!option || option.role !== role) {
        throw new HTTPException(400, {
          message: 'This model is not available: set its key first.',
        });
      }
      selections.set(role, ref);
      return modelSettings();
    },

    /** The model a new conversation starts with. */
    defaultRef,

    /** A model named by its ref (or, for older conversations, `null`: Melious's GLM). */
    resolve(ref: string | null): ResolvedModel {
      const named = ref ?? LEGACY_MODEL_REF;
      const { provider, modelId } = parse(named);
      const credentials = settings.find(provider.id);
      if (!credentials) {
        throw new HTTPException(503, {
          message: `Artemis has no ${provider.name} key now: an administrator sets it in its settings.`,
        });
      }
      return {
        provider,
        modelId,
        ref: refOf(provider.id, modelId),
        name: provider.nameOf(modelId),
        apiKey: credentials.key,
        region: credentials.region,
      };
    },

    /** How people name a model (for the prompt a conversation starts with). */
    nameOf(ref: string | null): string {
      const { provider, modelId } = parse(ref ?? LEGACY_MODEL_REF);
      return provider.nameOf(modelId);
    },

    /** How people name a model's provider. */
    providerNameOf(ref: string | null): string {
      return parse(ref ?? LEGACY_MODEL_REF).provider.name;
    },

    /** The id of a model's provider. */
    providerIdOf(ref: string | null): string {
      return parse(ref ?? LEGACY_MODEL_REF).provider.id;
    },

    /** The web tools a model's provider runs itself, when it does. */
    webToolsOf(ref: string | null) {
      return parse(ref ?? LEGACY_MODEL_REF).provider.webTools();
    },
  };
}

export type ModelCatalog = ReturnType<typeof createModelCatalog>;
