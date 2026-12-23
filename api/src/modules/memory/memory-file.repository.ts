import { and, asc, eq } from 'drizzle-orm';
import type { ArtemisDatabase } from '../../database/artemis-database';
import { memoryFiles } from './memory-file.entity';

export type MemoryFileRecord = typeof memoryFiles.$inferSelect;

export function createMemoryFileRepository(database: ArtemisDatabase) {
  const own = (accountId: string, name: string) =>
    and(eq(memoryFiles.accountId, accountId), eq(memoryFiles.name, name));

  return {
    find(accountId: string, name: string): MemoryFileRecord | undefined {
      return database.select().from(memoryFiles).where(own(accountId, name)).get();
    },

    /** The account's files, by name. */
    list(accountId: string): MemoryFileRecord[] {
      return database
        .select()
        .from(memoryFiles)
        .where(eq(memoryFiles.accountId, accountId))
        .orderBy(asc(memoryFiles.name))
        .all();
    },

    save(record: MemoryFileRecord): void {
      database
        .insert(memoryFiles)
        .values(record)
        .onConflictDoUpdate({ target: [memoryFiles.accountId, memoryFiles.name], set: record })
        .run();
    },

    delete(accountId: string, name: string): void {
      database.delete(memoryFiles).where(own(accountId, name)).run();
    },
  };
}

export type MemoryFileRepository = ReturnType<typeof createMemoryFileRepository>;
