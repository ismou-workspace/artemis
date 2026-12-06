import type { Service } from '@ismou-workspace/artemis-contracts';
import { eq } from 'drizzle-orm';
import type { ArtemisDatabase } from '../../database/artemis-database';
import { serviceCredentials } from './service-credential.entity';

/** How Artemis reaches one outside service, as stored. */
export interface ServiceCredentialRecord {
  service: Service;
  url: string | null;
  sandboxUrl: string | null;
  key: string | null;
  updatedBy: string;
  updatedAt: Date;
}

export function createServiceCredentialRepository(database: ArtemisDatabase) {
  return {
    find(service: Service): ServiceCredentialRecord | undefined {
      const row = database
        .select()
        .from(serviceCredentials)
        .where(eq(serviceCredentials.service, service))
        .get();
      return row && { ...row, service };
    },

    replace(record: ServiceCredentialRecord): void {
      database
        .insert(serviceCredentials)
        .values(record)
        .onConflictDoUpdate({ target: serviceCredentials.service, set: record })
        .run();
    },

    delete(service: Service): void {
      database.delete(serviceCredentials).where(eq(serviceCredentials.service, service)).run();
    },
  };
}

export type ServiceCredentialRepository = ReturnType<typeof createServiceCredentialRepository>;
