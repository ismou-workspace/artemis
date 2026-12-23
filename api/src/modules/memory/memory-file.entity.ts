import { integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** The files of the assistant's memory: their content is on the core storage. */
export const memoryFiles = sqliteTable(
  'memory_files',
  {
    /** Account id (OIDC `sub`). */
    accountId: text().notNull(),
    name: text().notNull(),
    /** Its content, a private file of this app on the core storage; none when it is empty. */
    storedFileId: text(),
    /** Counts its writes, from 1: the system context names it. */
    revision: integer().notNull(),
    /** In characters. */
    size: integer().notNull(),
    updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.accountId, table.name] })],
);
