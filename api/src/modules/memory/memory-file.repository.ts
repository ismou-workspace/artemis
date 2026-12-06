import { and, asc, eq, inArray } from 'drizzle-orm';
import type { ArtemisDatabase } from '../../database/artemis-database';
import { memoryFiles } from './memory-file.entity';

/** A file of the assistant's memory, as stored. */
export interface MemoryFileRecord {
  id: string;
  accountId: string;
  path: string;
  content: string;
  updatedAt: Date;
}

export function createMemoryFileRepository(database: ArtemisDatabase) {
  return {
    /** The account's files, by path. */
    listByAccount(accountId: string): MemoryFileRecord[] {
      return database
        .select()
        .from(memoryFiles)
        .where(eq(memoryFiles.accountId, accountId))
        .orderBy(asc(memoryFiles.path))
        .all();
    },

    find(fileId: string): MemoryFileRecord | undefined {
      return database.select().from(memoryFiles).where(eq(memoryFiles.id, fileId)).get();
    },

    findByPath(accountId: string, path: string): MemoryFileRecord | undefined {
      return database
        .select()
        .from(memoryFiles)
        .where(and(eq(memoryFiles.accountId, accountId), eq(memoryFiles.path, path)))
        .get();
    },

    /** Writes the file at `path`, in place of the one there. */
    put(accountId: string, path: string, content: string): MemoryFileRecord {
      return database
        .insert(memoryFiles)
        .values({ accountId, path, content, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: [memoryFiles.accountId, memoryFiles.path],
          set: { content, updatedAt: new Date() },
        })
        .returning()
        .get();
    },

    update(fileId: string, content: string): MemoryFileRecord | undefined {
      return database
        .update(memoryFiles)
        .set({ content, updatedAt: new Date() })
        .where(eq(memoryFiles.id, fileId))
        .returning()
        .get();
    },

    /** Moves files, each to its new path, at once. */
    move(moves: readonly { id: string; path: string }[]): void {
      database.transaction((transaction) => {
        for (const { id, path } of moves) {
          transaction
            .update(memoryFiles)
            .set({ path, updatedAt: new Date() })
            .where(eq(memoryFiles.id, id))
            .run();
        }
      });
    },

    deleteMany(fileIds: readonly string[]): void {
      if (fileIds.length === 0) return;
      database
        .delete(memoryFiles)
        .where(inArray(memoryFiles.id, [...fileIds]))
        .run();
    },

    deleteByAccount(accountId: string): void {
      database.delete(memoryFiles).where(eq(memoryFiles.accountId, accountId)).run();
    },
  };
}

export type MemoryFileRepository = ReturnType<typeof createMemoryFileRepository>;
