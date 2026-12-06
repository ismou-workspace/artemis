import { and, eq, gte, lt } from 'drizzle-orm';
import type { ArtemisDatabase } from '../../database/artemis-database';
import { webLookups } from './web-lookup.entity';

export function createWebLookupRepository(database: ArtemisDatabase) {
  return {
    /** What was found for `key` since `since`, as stored. */
    find(key: string, since: Date): unknown {
      return database
        .select({ value: webLookups.value })
        .from(webLookups)
        .where(and(eq(webLookups.key, key), gte(webLookups.createdAt, since)))
        .get()?.value;
    },

    replace(key: string, value: unknown): void {
      const record = { value, createdAt: new Date() };
      database
        .insert(webLookups)
        .values({ key, ...record })
        .onConflictDoUpdate({ target: webLookups.key, set: record })
        .run();
    },

    deleteExpired(before: Date): void {
      database.delete(webLookups).where(lt(webLookups.createdAt, before)).run();
    },
  };
}

export type WebLookupRepository = ReturnType<typeof createWebLookupRepository>;
