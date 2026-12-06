import {
  type Capabilities,
  SERVICES,
  type Service,
  type ServiceSetting,
} from '@ismou-workspace/artemis-contracts';
import { HTTPException } from 'hono/http-exception';
import type {
  ServiceCredentialRecord,
  ServiceCredentialRepository,
} from './service-credential.repository';

/** How many last characters of a key administrators see, to recognize it. */
const KEY_HINT_LENGTH = 4;

/** What Artemis needs to reach a service. */
export interface ServiceCredentials {
  key: string;
}

/** The keys the environment may set at first (`seed`), by service. */
export type ServiceSeeds = Partial<Record<Service, string | undefined>>;

const SERVICE_NAMES: Readonly<Record<Service, string>> = {
  anthropic: 'Claude (Anthropic)',
  brave: 'Brave Search',
  groq: 'Groq',
  openai: 'OpenAI',
};

export interface ServiceSettingsServiceOptions {
  credentials: ServiceCredentialRepository;
}

/**
 * The outside services Artemis reaches (Claude, Brave Search, Groq, OpenAI), set by
 * administrators of the platform's apps for every account with their keys: none at first (unless
 * the environment names them). Claude is the one Artemis can't answer without; Brave Search adds
 * pictures and products, Groq dictation, OpenAI pictures drawn (and dictation without Groq).
 */
export function createServiceSettingsService({
  credentials: repository,
}: ServiceSettingsServiceOptions) {
  const toSetting = (
    service: Service,
    record: ServiceCredentialRecord | undefined,
  ): ServiceSetting => ({
    service,
    configured: record !== undefined,
    keyHint: record ? record.key.slice(-KEY_HINT_LENGTH) : null,
    updatedAt: record?.updatedAt.toISOString() ?? null,
  });

  function find(service: Service): ServiceCredentials | undefined {
    const record = repository.find(service);
    return record && { key: record.key };
  }

  return {
    settings(): ServiceSetting[] {
      return SERVICES.map((service) => toSetting(service, repository.find(service)));
    },

    /** How to reach the service now, if an administrator set it. */
    find,

    /** How to reach the service now; a 503 until an administrator set it. */
    get(service: Service): ServiceCredentials {
      const found = find(service);
      if (!found) {
        throw new HTTPException(503, {
          message: `Artemis has no ${SERVICE_NAMES[service]} key yet: an administrator sets it in its settings.`,
        });
      }
      return found;
    },

    capabilities(): Capabilities {
      const set = (service: Service) => repository.find(service) !== undefined;
      return {
        assistant: set('anthropic'),
        visuals: set('brave'),
        dictation: set('groq') || set('openai'),
        imageGeneration: set('openai'),
      };
    },

    /** Sets a service's key, in place of the one it had. */
    update(service: Service, key: string, updatedBy: string): ServiceSetting {
      const record: ServiceCredentialRecord = { service, key, updatedBy, updatedAt: new Date() };
      repository.replace(record);
      return toSetting(service, record);
    },

    /** Forgets a service: what it adds stops until it is set again. */
    clear(service: Service): void {
      repository.delete(service);
    },

    /**
     * Sets the services the environment names when they are not set yet: a deployment
     * configured once; administrators change them in the settings afterwards.
     */
    seed(seeds: ServiceSeeds): void {
      for (const service of SERVICES) {
        const key = seeds[service];
        if (!key || repository.find(service)) continue;
        repository.replace({ service, key, updatedBy: 'environment', updatedAt: new Date() });
      }
    },
  };
}

export type ServiceSettingsService = ReturnType<typeof createServiceSettingsService>;
