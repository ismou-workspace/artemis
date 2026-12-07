import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

/**
 * The messages in the search index: each one's row (`id`) in `message_search`, the full-text
 * index of what people and the assistant wrote (an FTS5 table, made by a migration of its own,
 * which Drizzle doesn't describe). The index needs whole numbers for its rows, which messages
 * don't have.
 */
export const messageSearchEntries = sqliteTable(
  'message_search_entries',
  {
    /** Its row in `message_search`. */
    id: integer().primaryKey({ autoIncrement: true }),
    /** `messages.id`. */
    messageId: text().notNull(),
    /** `conversations.id`: its conversation's entries go with it. */
    conversationId: text().notNull(),
  },
  (table) => [
    uniqueIndex('message_search_entries_message_index').on(table.messageId),
    index('message_search_entries_conversation_index').on(table.conversationId),
  ],
);
