import type { AppSession } from '@ismou-workspace/app-server';
import type { EntityProviderList, EntityTypeDefinition } from '@ismou-workspace/contracts';
import type { Logger } from '@ismou-workspace/server-kit';
import { EntityCallError, type EntityGateway } from './entity.gateway';

/** The entity types of the core, and who provides them to an account. */
export interface EntityCatalog {
  types: EntityTypeDefinition[];
  providers: EntityProviderList['providers'];
}

export interface EntityCatalogServiceOptions {
  entities: Pick<EntityGateway, 'types' | 'providers'>;
  logger: Logger;
}

/**
 * What each account can reach through the core, as last read, so a message never waits for the
 * core to be told of it: the one kept is given at once and read again behind, for the next message.
 * Kept in memory, a restart reads it anew. It only informs the assistant: its entity tools ask the
 * core itself, which checks every call.
 */
export function createEntityCatalogService({ entities, logger }: EntityCatalogServiceOptions) {
  const kept = new Map<string, EntityCatalog>();
  /** The reading under way for an account, one at a time. */
  const reading = new Map<string, Promise<EntityCatalog | 'unavailable'>>();

  function read(accountId: string, session: AppSession): Promise<EntityCatalog | 'unavailable'> {
    const under = reading.get(accountId);
    if (under) return under;
    const next: Promise<EntityCatalog | 'unavailable'> = Promise.all([
      entities.types(session),
      entities.providers(session),
    ])
      .then(([types, providers]) => {
        const catalog = { types, providers };
        // Forgotten meanwhile: nothing of the account is kept again.
        if (reading.get(accountId) === next) kept.set(accountId, catalog);
        return catalog;
      })
      .catch((error: unknown) => {
        if (!(error instanceof EntityCallError)) throw error;
        logger.warn({ err: error }, 'The entity types could not be read.');
        return 'unavailable' as const;
      })
      .finally(() => {
        if (reading.get(accountId) === next) reading.delete(accountId);
      });
    reading.set(accountId, next);
    return next;
  }

  return {
    /** The one last read; read now when there is none, `'unavailable'` when the core refuses then. */
    current(accountId: string, session: AppSession): Promise<EntityCatalog | 'unavailable'> {
      const known = kept.get(accountId);
      const fresh = read(accountId, session);
      if (!known) return fresh;
      fresh.catch((error: unknown) => {
        logger.error({ err: error }, 'The entity types could not be read again.');
      });
      return Promise.resolve(known);
    },

    forget(accountId: string): void {
      kept.delete(accountId);
      reading.delete(accountId);
    },
  };
}

export type EntityCatalogService = ReturnType<typeof createEntityCatalogService>;
