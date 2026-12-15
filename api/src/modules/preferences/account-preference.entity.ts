import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** How each account likes Artemis, once it changed the defaults. */
export const accountPreferences = sqliteTable('account_preferences', {
  /** Account id (OIDC `sub`). */
  accountId: text().primaryKey(),
  instructions: text().notNull(),
  memory: integer({ mode: 'boolean' }).notNull(),
  /** Developer mode: an administrator sees the compacted spans of its conversations. */
  developerMode: integer({ mode: 'boolean' }).notNull().default(false),
  updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
});
