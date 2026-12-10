import type { Service } from '@ismou-workspace/artemis-contracts';
import type { SecretBox } from '@ismou-workspace/server-kit';
import { eq } from 'drizzle-orm';
import type { ArtemisDatabase } from '../../database/artemis-database';
import { serviceCredentials } from './service-credential.entity';

/** The key of one outside service, as stored. */
export interface ServiceCredentialRecord {
  service: Service;
  key: string;
  updatedBy: string;
  updatedAt: Date;
}

/** The services' keys: sealed in the database, opened as they are read. */
export function createServiceCredentialRepository(database: ArtemisDatabase, secrets: SecretBox) {
  return {
    /** A service's key; none when it isn't set, or when Artemis's key can't open it. */
    find(service: Service): ServiceCredentialRecord | undefined {
      const row = database
        .select()
        .from(serviceCredentials)
        .where(eq(serviceCredentials.service, service))
        .get();
      const key = row && secrets.open(row.key);
      return row && key !== undefined ? { ...row, service, key } : undefined;
    },

    replace(record: ServiceCredentialRecord): void {
      const values = { ...record, key: secrets.seal(record.key) };
      database
        .insert(serviceCredentials)
        .values(values)
        .onConflictDoUpdate({ target: serviceCredentials.service, set: values })
        .run();
    },

    delete(service: Service | 'anthropic' | 'groq'): void {
      database.delete(serviceCredentials).where(eq(serviceCredentials.service, service)).run();
    },
  };
}

export type ServiceCredentialRepository = ReturnType<typeof createServiceCredentialRepository>;
