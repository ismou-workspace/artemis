import { randomUUID } from 'node:crypto';
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import type { ChunkLedgerEntry } from './compaction-ledger';

/**
 * A compacted span of a conversation's turns: its summary, and what its tools did. A chunk holds
 * on every path through its last message (`endMessageId`), so one row serves every branch below.
 */
export const conversationChunks = sqliteTable(
  'conversation_chunks',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    conversationId: text().notNull(),
    /** The id the model cites (`s-4f2k9`): short, and unique among the conversation's chunks. */
    shortId: text().notNull(),
    /** The chunk before this one on its path; `null` for the first. */
    parentId: text(),
    /** The last message of the chunk, an answer: the cut the chunk stands for. */
    endMessageId: text().notNull(),
    /** The ordinals of the chunk's first and last turns on the path it was made on, for display. */
    firstTurn: integer().notNull(),
    lastTurn: integer().notNull(),
    /** The summary's short paragraph: always shown to the model while the chunk is recent. */
    small: text().notNull(),
    /** The summary's full text, read with `read_summary`. */
    detailed: text().notNull(),
    /** Words a search for the chunk uses. */
    keywords: text({ mode: 'json' }).$type<string[]>().notNull(),
    /** What the chunk's tools did, from the calls themselves (never from the summary). */
    ledger: text({ mode: 'json' }).$type<ChunkLedgerEntry[]>().notNull(),
    model: text().notNull(),
    inputTokens: integer().notNull(),
    outputTokens: integer().notNull(),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [
    index('conversation_chunks_conversation_index').on(table.conversationId),
    index('conversation_chunks_end_index').on(table.endMessageId),
  ],
);
