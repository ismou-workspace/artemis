import { randomUUID } from 'node:crypto';
import {
  BUILTIN_SEARCH_SERVICES,
  type Capabilities,
  FEATURE_PROVIDERS,
  FEATURES,
  type Feature,
  type FeatureProvider,
  type FeatureSetting,
  type InferenceRegion,
  MODEL_PROVIDERS,
  REGIONAL_SERVICES,
  SELF_HOSTED_SERVICES,
  SERVICE_KEY_LIMITS,
  SERVICES,
  type Service,
  type ServiceKey,
  type ServiceSetting,
} from '@ismou-workspace/artemis-contracts';
import { HTTPException } from 'hono/http-exception';
import type { ModelSelectionRepository } from '../models/model-selection.repository';
import type { ServiceKeyRecord, ServiceKeyRepository } from './service-key.repository';

/** How many last characters of a key administrators see, to recognize it. */
const KEY_HINT_LENGTH = 4;

/** What Artemis needs to reach a service. */
export interface ServiceCredentials {
  key: string;
  /** Where a self-hosted service is reached. */
  url?: string;
  /** Where its inference is kept, for a regional service. */
  region?: InferenceRegion;
}

/** The keys (and addresses) the environment may set at first (`seed`), by service. */
export type ServiceSeeds = Partial<
  Record<Service, { key: string | undefined; url?: string | undefined }>
>;

/** The services' names, as the errors say them. */
const PROVIDER_NAMES: Readonly<Record<FeatureProvider, string>> = {
  builtin: 'The model’s own search',
  melious: 'Melious',
  mistral: 'Mistral AI',
  brave: 'Brave Search',
  exa: 'Exa',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  dormice: 'Dormice',
  typesafe: 'TypeSafe AI',
};

/** The legacy services names removed during startup. */
const LEGACY_SERVICES = ['groq'] as const;

export interface ServiceSettingsServiceOptions {
  keys: ServiceKeyRepository;
  /** Which provider does each feature, beside the models chosen. */
  selections: ModelSelectionRepository;
}

/**
 * The outside services Artemis reaches (model providers, search, Dormice), set by administrators of
 * the platform's apps for every account with their keys: none at first (unless the environment
 * names them). Each feature besides answering is done by one of them (`FEATURE_PROVIDERS`), the
 * one an administrator chose; Brave Search takes up to three keys, handed over in turn.
 */
export function createServiceSettingsService({
  keys: repository,
  selections,
}: ServiceSettingsServiceOptions) {
  const toKey = (record: ServiceKeyRecord): ServiceKey => ({
    id: record.id,
    keyHint: record.key.slice(-KEY_HINT_LENGTH),
    updatedAt: record.updatedAt.toISOString(),
  });

  const settingOf = (service: Service): ServiceSetting => ({
    service,
    keys: repository.list(service).map(toKey),
    limit: SERVICE_KEY_LIMITS[service],
    url: repository.list(service)[0]?.url ?? null,
    region: repository.list(service)[0]?.region ?? null,
  });

  /** The keys of a service, in the order Artemis uses them. */
  function keysOf(service: Service): string[] {
    return repository.list(service).map((record) => record.key);
  }

  function find(service: Service): ServiceCredentials | undefined {
    const [first] = repository.list(service);
    return (
      first && {
        key: first.key,
        ...(first.url !== null && { url: first.url }),
        ...(first.region !== null && { region: first.region }),
      }
    );
  }

  const hasKey = (service: Service) => keysOf(service).length > 0;

  /** The provider of the model new conversations start with: the one chosen, else the first set. */
  function chatService(): Service | undefined {
    const ref = selections.find('chat');
    const chosen = MODEL_PROVIDERS.find((provider) => ref?.startsWith(`${provider}:`));
    return chosen && hasKey(chosen) ? chosen : MODEL_PROVIDERS.find(hasKey);
  }

  const searchesItself = () => {
    const service = chatService();
    return service !== undefined && BUILTIN_SEARCH_SERVICES.includes(service);
  };

  /** Those that can do a feature now: services with a key, `builtin` when the model has it. */
  const candidates = (feature: Feature): FeatureProvider[] =>
    FEATURE_PROVIDERS[feature].filter((provider) =>
      provider === 'builtin' ? searchesItself() : hasKey(provider),
    );

  /** The one doing it: the one chosen while it can, else the first that can. */
  function providerFor(feature: Feature): FeatureProvider | undefined {
    const available = candidates(feature);
    const chosen = selections.find(feature);
    return available.find((service) => service === chosen) ?? available[0];
  }

  function features(): FeatureSetting[] {
    return FEATURES.map((feature) => ({
      feature,
      providers: candidates(feature),
      selected: providerFor(feature) ?? null,
    }));
  }

  return {
    providerFor,

    features,

    /** Chooses who does a feature, among those that can. */
    select(feature: Feature, provider: FeatureProvider): FeatureSetting[] {
      if (!candidates(feature).includes(provider)) {
        throw new HTTPException(400, {
          message:
            provider === 'builtin'
              ? 'The model chosen for new conversations has no search of its own.'
              : `${PROVIDER_NAMES[provider]} can't do that now: set its key first.`,
        });
      }
      selections.set(feature, provider);
      return features();
    },

    settings(): ServiceSetting[] {
      return SERVICES.map((service) => settingOf(service));
    },

    /** How to reach a one-key service now, if an administrator set it. */
    find,

    /** How to reach a one-key service now; a 503 until an administrator set it. */
    get(service: Service): ServiceCredentials {
      const found = find(service);
      if (!found) {
        throw new HTTPException(503, {
          message: `Artemis has no ${PROVIDER_NAMES[service]} key yet: an administrator sets it in its settings.`,
        });
      }
      return found;
    },

    /** Every key of a service, in the order Artemis uses them (empty until one is set). */
    keysOf,

    capabilities(): Capabilities {
      const set = (service: Service) => keysOf(service).length > 0;
      const dictation = providerFor('dictation');
      return {
        assistant: MODEL_PROVIDERS.some(set),
        visuals: set('brave'),
        dictation: dictation === undefined ? null : dictation === 'openai' ? 'live' : 'recorded',
        imageGeneration: set('openai'),
        sandbox: providerFor('sandbox') !== undefined,
      };
    },

    /**
     * Adds a key to a service. A one-key service has its key replaced; a service with several
     * keys refuses one more past its limit: an administrator removes one first.
     */
    update(
      service: Service,
      { key, url }: { key: string; url?: string | undefined },
      updatedBy: string,
    ): ServiceSetting {
      const limit = SERVICE_KEY_LIMITS[service];
      const selfHosted = SELF_HOSTED_SERVICES.includes(service);
      if (selfHosted && !url) {
        throw new HTTPException(400, {
          message: `${PROVIDER_NAMES[service]} is hosted by you: give its address.`,
        });
      }
      const record = {
        id: randomUUID(),
        service,
        key,
        url: selfHosted ? (url ?? null) : null,
        // A key replaced keeps where its inference was to run.
        region: repository.list(service)[0]?.region ?? null,
        updatedBy,
        updatedAt: new Date(),
      };
      if (limit === 1) {
        repository.replace(record);
      } else {
        if (repository.list(service).length >= limit) {
          throw new HTTPException(409, {
            message: `${PROVIDER_NAMES[service]} takes ${limit} keys: remove one before adding another.`,
          });
        }
        repository.add(record);
      }
      return settingOf(service);
    },

    /** Keeps a regional service's inference to a region, or lets the provider place it. */
    setRegion(service: Service, region: InferenceRegion | null): ServiceSetting {
      if (!REGIONAL_SERVICES.includes(service)) {
        throw new HTTPException(400, {
          message: `${PROVIDER_NAMES[service]} has no choice of region.`,
        });
      }
      if (!hasKey(service)) {
        throw new HTTPException(404, { message: `Set the ${PROVIDER_NAMES[service]} key first.` });
      }
      repository.setRegion(service, region);
      return settingOf(service);
    },

    /** Removes one key of a service, by its id. */
    removeKey(service: Service, id: string): ServiceSetting {
      if (!repository.list(service).some((record) => record.id === id)) {
        throw new HTTPException(404, { message: 'No such key.' });
      }
      repository.remove(service, id);
      return settingOf(service);
    },

    /** Forgets a service: every key goes, and what it adds stops until it is set again. */
    clear(service: Service): void {
      repository.deleteService(service);
    },

    /**
     * Sets the services the environment names when they have no key yet: a deployment configured
     * once; administrators change them in the settings afterwards.
     */
    seed(seeds: ServiceSeeds): void {
      for (const legacy of LEGACY_SERVICES) repository.deleteService(legacy);
      for (const service of SERVICES) {
        const { key, url } = seeds[service] ?? {};
        if (!key || keysOf(service).length > 0) continue;
        if (SELF_HOSTED_SERVICES.includes(service) && !url) continue;
        repository.add({
          id: randomUUID(),
          service,
          key,
          url: url ?? null,
          region: null,
          updatedBy: 'environment',
          updatedAt: new Date(),
        });
      }
    },
  };
}

export type ServiceSettingsService = ReturnType<typeof createServiceSettingsService>;
