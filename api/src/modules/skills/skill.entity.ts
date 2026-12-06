import { randomUUID } from 'node:crypto';
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

/**
 * The skills of every account (Claude's Agent Skills), each uploaded to Claude's Skills API: one
 * per name for an account, a new upload of a name adding a version of it.
 */
export const skills = sqliteTable(
  'skills',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    /** Account id (OIDC `sub`) of its owner. */
    accountId: text().notNull(),
    /** The skill in Claude's Skills API. */
    anthropicSkillId: text().notNull(),
    /** Its latest version there: the one new conversations are given, pinned. */
    versionId: text().notNull(),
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
    index('skills_anthropic_index').on(table.anthropicSkillId),
  ],
);
