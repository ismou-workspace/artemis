import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * The conversation each account is holding: memory learns from it once the account moves to
 * another one, or after an hour without a message.
 */
export const activeConversations = sqliteTable('active_conversations', {
  /** Account id (OIDC `sub`). */
  accountId: text().primaryKey(),
  conversationId: text().notNull(),
  /** When the account last wrote in it. */
  activeAt: integer({ mode: 'timestamp_ms' }).notNull(),
});
