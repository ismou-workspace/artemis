import { randomUUID } from 'node:crypto';
import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

/** The skills uploaded by each account, kept entirely in Artemis storage. */
export const skills = sqliteTable(
  'skills',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    /** Account id (OIDC `sub`) of its owner. */
    accountId: text().notNull(),
    /** Its files, keyed by their paths and stored as base64. */
    files: text({ mode: 'json' }).$type<{ path: string; content: string }[]>().notNull(),
    /** Its name, from its `SKILL.md`. */
    name: text().notNull(),
    description: text().notNull(),
    /** Turned on: new conversations are given it. */
    enabled: integer({ mode: 'boolean' }).notNull(),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [
    uniqueIndex('skills_account_name_index').on(table.accountId, table.name),
  ],
);
