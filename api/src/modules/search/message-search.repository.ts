import { eq, sql } from 'drizzle-orm';
import type { ArtemisDatabase } from '../../database/artemis-database';
import { messageSearchEntries } from './message-search-entry.entity';

/** How many words of a message its excerpt holds, around what matched. */
const EXCERPT_TOKENS = 12;

/** A message found, as stored. */
export interface MessageSearchHit {
  id: string;
  conversationId: string;
  conversationTitle: string | null;
  author: 'person' | 'assistant';
  createdAt: Date;
  excerpt: string;
}

interface HitRow {
  id: string;
  conversationId: string;
  conversationTitle: string | null;
  author: 'person' | 'assistant';
  createdAt: number;
  excerpt: string | null;
}

/**
 * The full-text index of messages (`message_search`, FTS5: lower case, without accents), each
 * message at the row of its `message_search_entries`. Searches cover the account's conversations
 * kept (never the temporary ones), each message of every version.
 */
export function createMessageSearchRepository(database: ArtemisDatabase) {
  /** The account's messages matching `match` (an FTS5 query), from its kept conversations. */
  const matching = (accountId: string, match: string) => sql`
    FROM message_search
    JOIN message_search_entries AS entry ON entry.id = message_search.rowid
    JOIN messages AS message ON message.id = entry.message_id
    JOIN conversations AS conversation ON conversation.id = message.conversation_id
    WHERE message_search MATCH ${match}
      AND conversation.account_id = ${accountId}
      AND conversation.temporary IS NULL`;

  return {
    /** Puts the message's text in the index, in place of what it held of it. */
    replace(message: { id: string; conversationId: string; text: string }): void {
      const entry = database
        .select({ id: messageSearchEntries.id })
        .from(messageSearchEntries)
        .where(eq(messageSearchEntries.messageId, message.id))
        .get();
      if (entry) database.run(sql`DELETE FROM message_search WHERE rowid = ${entry.id}`);
      const id =
        entry?.id ??
        database
          .insert(messageSearchEntries)
          .values({ messageId: message.id, conversationId: message.conversationId })
          .returning({ id: messageSearchEntries.id })
          .get().id;
      if (message.text) {
        database.run(sql`INSERT INTO message_search (rowid, text) VALUES (${id}, ${message.text})`);
      }
    },

    deleteByConversation(conversationId: string): void {
      database.run(sql`
        DELETE FROM message_search WHERE rowid IN (
          SELECT id FROM message_search_entries WHERE conversation_id = ${conversationId}
        )`);
      database
        .delete(messageSearchEntries)
        .where(eq(messageSearchEntries.conversationId, conversationId))
        .run();
    },

    /** The account's messages matching `match` (an FTS5 query), latest first. */
    list(accountId: string, match: string, limit: number): MessageSearchHit[] {
      const rows = database.all<HitRow>(sql`
        SELECT
          message.id AS id,
          message.conversation_id AS conversationId,
          conversation.title AS conversationTitle,
          message.author AS author,
          message.created_at AS createdAt,
          snippet(message_search, 0, '', '', '…', ${EXCERPT_TOKENS}) AS excerpt
        ${matching(accountId, match)}
        ORDER BY message.created_at DESC
        LIMIT ${limit}`);
      return rows.map((row) => ({
        ...row,
        createdAt: new Date(row.createdAt),
        excerpt: (row.excerpt ?? '').replace(/\s+/g, ' ').trim(),
      }));
    },

    count(accountId: string, match: string): number {
      return (
        database.get<{ total: number }>(sql`SELECT count(*) AS total ${matching(accountId, match)}`)
          ?.total ?? 0
      );
    },
  };
}

export type MessageSearchRepository = ReturnType<typeof createMessageSearchRepository>;
