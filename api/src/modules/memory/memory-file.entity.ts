import { randomUUID } from 'node:crypto';
import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

/**
 * The files of the assistant's memory of each account: Melious writes them with its memory tool,
 * under `/memories`, and people read, change or erase them in Artemis's settings. A folder is
 * the paths of its files: none is stored.
 */
export const memoryFiles = sqliteTable(
  'memory_files',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    /** Account id (OIDC `sub`) of the person it is about. */
    accountId: text().notNull(),
    /** Its path, normalized: `/memories/preferences.md`. */
    path: text().notNull(),
    content: text().notNull(),
    updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [uniqueIndex('memory_files_path_index').on(table.accountId, table.path)],
);
