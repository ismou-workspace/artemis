import {
  type Capabilities,
  SERVICE_FIELDS,
  SERVICES,
  type Service,
  type ServiceInputSchema,
  type ServiceSetting,
} from '@ismou-workspace/artemis-contracts';
import { HTTPException } from 'hono/http-exception';
import type { z } from 'zod';
import type {
  ServiceCredentialRecord,
  ServiceCredentialRepository,
} from './service-credential.repository';

/** How many last characters of a key administrators see, to recognize it. */
const KEY_HINT_LENGTH = 4;

/** An address as given: `undefined` keeps the saved one, `null` forgets it. */
function kept(given: string | null | undefined, saved: string | null | undefined): string | null {
  return given === undefined ? (saved ?? null) : given;
}

/** What Artemis needs to reach a service. */
export interface ServiceCredentials {
  /** Its address: Hindsight's, or a self-hosted E2B's (its cloud when `null`). */
  url: string | null;
  /** Where a self-hosted E2B's sandboxes are reached, when not at `url`. */
  sandboxUrl: string | null;
  /** Its key; Hindsight may have none. */
  key: string | null;
}

/** A service as the environment may set it at first (`seed`). */
export interface ServiceSeed {
  url?: string;
  sandboxUrl?: string;
  key?: string;
}

export type ServiceSeeds = Partial<Record<Service, ServiceSeed | undefined>>;

const SERVICE_NAMES: Readonly<Record<Service, string>> = {
  anthropic: 'Claude (Anthropic)',
  hindsight: 'Hindsight',
  e2b: 'E2B',
  exa: 'Exa',
  brave: 'Brave Search',
  typesafe: 'TypeSafe',
};

export interface ServiceSettingsServiceOptions {
  credentials: ServiceCredentialRepository;
}

/**
 * The outside services Artemis reaches (Claude, Hindsight, E2B, Exa, Brave Search, TypeSafe),
 * set by administrators of the platform's apps for every account: none at first (unless the
 * environment names them). Claude is the one Artemis can't answer without; each other one adds
 * what it does (memory, a sandbox, the web, pictures, the Auto effort).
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
    url: record?.url ?? null,
    sandboxUrl: record?.sandboxUrl ?? null,
    keyHint: record?.key ? record.key.slice(-KEY_HINT_LENGTH) : null,
    updatedAt: record?.updatedAt.toISOString() ?? null,
  });

  function find(service: Service): ServiceCredentials | undefined {
    const record = repository.find(service);
    return record && { url: record.url, sandboxUrl: record.sandboxUrl, key: record.key };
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
          message: `Artemis has no ${SERVICE_NAMES[service]} yet: an administrator sets it in its settings.`,
        });
      }
      return found;
    },

    capabilities(): Capabilities {
      const configured = (service: Service) => repository.find(service) !== undefined;
      return {
        assistant: configured('anthropic'),
        memory: configured('hindsight'),
        sandbox: configured('e2b'),
        webSearch: configured('exa'),
        visuals: configured('brave'),
      };
    },

    /**
     * Sets a service with what it takes (`SERVICE_FIELDS`). Without a key, the saved one stays;
     * an address left out stays too, and `null` forgets an optional one (E2B's cloud again).
     */
    update(
      service: Service,
      input: z.output<typeof ServiceInputSchema>,
      updatedBy: string,
    ): ServiceSetting {
      const fields = SERVICE_FIELDS[service];
      const name = SERVICE_NAMES[service];
      const saved = repository.find(service);
      if (fields.address === 'none' && input.url != null) {
        throw new HTTPException(400, { message: `${name} has no address to set.` });
      }
      if (!fields.sandboxAddress && input.sandboxUrl != null) {
        throw new HTTPException(400, { message: `${name} has no sandbox address to set.` });
      }
      const url = fields.address === 'none' ? null : kept(input.url, saved?.url);
      const sandboxUrl = fields.sandboxAddress ? kept(input.sandboxUrl, saved?.sandboxUrl) : null;
      const key = input.key ?? saved?.key ?? null;
      if (fields.address === 'required' && !url) {
        throw new HTTPException(400, { message: `Give the address of ${name}.` });
      }
      if (sandboxUrl && !url) {
        throw new HTTPException(400, {
          message: `Give the address of ${name} too: its sandboxes go with it.`,
        });
      }
      if (fields.key === 'required' && !key) {
        throw new HTTPException(400, { message: `Give the key of ${name}.` });
      }
      const record: ServiceCredentialRecord = {
        service,
        url,
        sandboxUrl,
        key,
        updatedBy,
        updatedAt: new Date(),
      };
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
        const seed = seeds[service];
        if (!seed || repository.find(service)) continue;
        repository.replace({
          service,
          url: seed.url ?? null,
          sandboxUrl: seed.sandboxUrl ?? null,
          key: seed.key ?? null,
          updatedBy: 'environment',
          updatedAt: new Date(),
        });
      }
    },
  };
}

export type ServiceSettingsService = ReturnType<typeof createServiceSettingsService>;
