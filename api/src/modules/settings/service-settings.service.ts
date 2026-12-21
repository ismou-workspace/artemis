import { randomUUID } from 'node:crypto';
import {
  type Capabilities,
  MODEL_PROVIDERS,
  SERVICE_KEY_LIMITS,
  SERVICES,
  type Service,
  type ServiceKey,
  type ServiceSetting,
} from '@ismou-workspace/artemis-contracts';
import { HTTPException } from 'hono/http-exception';
import type { ServiceKeyRecord, ServiceKeyRepository } from './service-key.repository';

/** How many last characters of a key administrators see, to recognize it. */
const KEY_HINT_LENGTH = 4;

/** What Artemis needs to reach a service. */
export interface ServiceCredentials {
  key: string;
}

/** The keys the environment may set at first (`seed`), by service. */
export type ServiceSeeds = Partial<Record<Service, string | undefined>>;

/** The services' names, as the errors say them. */
const SERVICE_NAMES: Readonly<Record<Service, string>> = {
  melious: 'Melious',
  mistral: 'Mistral AI',
  brave: 'Brave Search',
  openai: 'OpenAI',
};

/** The legacy services names removed during startup. */
const LEGACY_SERVICES = ['anthropic', 'groq'] as const;

export interface ServiceSettingsServiceOptions {
  keys: ServiceKeyRepository;
}

/**
 * The outside services Artemis reaches (Melious, Brave Search, OpenAI), set by administrators of
 * the platform's apps for every account with their keys: none at first (unless the environment
 * names them). Melious powers chat, hosted tools and dictation; Brave Search adds pictures and
 * products, with up to three keys handed over in turn; OpenAI draws pictures.
 */
export function createServiceSettingsService({ keys: repository }: ServiceSettingsServiceOptions) {
  const toKey = (record: ServiceKeyRecord): ServiceKey => ({
    id: record.id,
    keyHint: record.key.slice(-KEY_HINT_LENGTH),
    updatedAt: record.updatedAt.toISOString(),
  });

  const settingOf = (service: Service): ServiceSetting => ({
    service,
    keys: repository.list(service).map(toKey),
    limit: SERVICE_KEY_LIMITS[service],
  });

  /** The keys of a service, in the order Artemis uses them. */
  function keysOf(service: Service): string[] {
    return repository.list(service).map((record) => record.key);
  }

  function find(service: Service): ServiceCredentials | undefined {
    const [first] = keysOf(service);
    return first === undefined ? undefined : { key: first };
  }

  return {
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
          message: `Artemis has no ${SERVICE_NAMES[service]} key yet: an administrator sets it in its settings.`,
        });
      }
      return found;
    },

    /** Every key of a service, in the order Artemis uses them (empty until one is set). */
    keysOf,

    capabilities(): Capabilities {
      const set = (service: Service) => keysOf(service).length > 0;
      return {
        assistant: MODEL_PROVIDERS.some(set),
        visuals: set('brave'),
        dictation: set('melious'),
        imageGeneration: set('openai'),
      };
    },

    /**
     * Adds a key to a service. A one-key service has its key replaced; a service with several
     * keys refuses one more past its limit: an administrator removes one first.
     */
    update(service: Service, key: string, updatedBy: string): ServiceSetting {
      const limit = SERVICE_KEY_LIMITS[service];
      const record = { id: randomUUID(), service, key, updatedBy, updatedAt: new Date() };
      if (limit === 1) {
        repository.replace(record);
      } else {
        if (repository.list(service).length >= limit) {
          throw new HTTPException(409, {
            message: `${SERVICE_NAMES[service]} takes ${limit} keys: remove one before adding another.`,
          });
        }
        repository.add(record);
      }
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
        const key = seeds[service];
        if (!key || keysOf(service).length > 0) continue;
        repository.add({
          id: randomUUID(),
          service,
          key,
          updatedBy: 'environment',
          updatedAt: new Date(),
        });
      }
    },
  };
}

export type ServiceSettingsService = ReturnType<typeof createServiceSettingsService>;
