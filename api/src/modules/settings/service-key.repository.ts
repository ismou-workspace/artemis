import type { SecretBox } from '@ismou-workspace/server-kit';
import { and, asc, eq } from 'drizzle-orm';
import type { ArtemisDatabase } from '../../database/artemis-database';
import { serviceKeys } from './service-key.entity';

/** One key of an outside service, as stored and opened. */
export interface ServiceKeyRecord {
  id: string;
  service: string;
  position: number;
  key: string;
  updatedBy: string;
  updatedAt: Date;
}

/** The services' keys: sealed in the database, opened as they are read. */
export function createServiceKeyRepository(database: ArtemisDatabase, secrets: SecretBox) {
  return {
    /** A service's keys, in the order Artemis uses them; a key Artemis's key can't open is left out. */
    list(service: string): ServiceKeyRecord[] {
      return database
        .select()
        .from(serviceKeys)
        .where(eq(serviceKeys.service, service))
        .orderBy(asc(serviceKeys.position))
        .all()
        .flatMap((row) => {
          const key = secrets.open(row.key);
          return key === undefined ? [] : [{ ...row, key }];
        });
    },

    /** Adds a key after the service's others. */
    add(record: Omit<ServiceKeyRecord, 'position'>): void {
      const last = database
        .select({ position: serviceKeys.position })
        .from(serviceKeys)
        .where(eq(serviceKeys.service, record.service))
        .orderBy(asc(serviceKeys.position))
        .all()
        .at(-1);
      database
        .insert(serviceKeys)
        .values({
          ...record,
          key: secrets.seal(record.key),
          position: (last?.position ?? -1) + 1,
        })
        .run();
    },

    /** Replaces every key of a service with one. */
    replace(record: Omit<ServiceKeyRecord, 'position'>): void {
      database.transaction((tx) => {
        tx.delete(serviceKeys).where(eq(serviceKeys.service, record.service)).run();
        tx.insert(serviceKeys)
          .values({ ...record, key: secrets.seal(record.key), position: 0 })
          .run();
      });
    },

    /** Removes one key of a service. */
    remove(service: string, id: string): void {
      database
        .delete(serviceKeys)
        .where(and(eq(serviceKeys.service, service), eq(serviceKeys.id, id)))
        .run();
    },

    /** Removes every key of a service. */
    deleteService(service: string): void {
      database.delete(serviceKeys).where(eq(serviceKeys.service, service)).run();
    },
  };
}

export type ServiceKeyRepository = ReturnType<typeof createServiceKeyRepository>;
