import { randomUUID } from 'node:crypto';
import type { AnswerStatus, Effort } from '@ismou-workspace/artemis-contracts';
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import type { AnswerContent, PersonContent } from './message-content';

/** The messages of every conversation: what people write, and the assistant's answers. */
export const messages = sqliteTable(
  'messages',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    conversationId: text().notNull(),
    /** The message it follows (`messages.id`); `null` for a first message. */
    parentId: text(),
    author: text().$type<'person' | 'assistant'>().notNull(),
    /** Answers only: the model that wrote it. */
    model: text(),
    /** Answers only: how much Melious thought. */
    effort: text().$type<Effort>(),
    /** Answers only. */
    status: text().$type<AnswerStatus>(),
    /** Answers only: why it failed, when it did. */
    error: text(),
    /** `PersonContent` for a person's message, `AnswerContent` for an answer. */
    content: text({ mode: 'json' }).$type<PersonContent | AnswerContent>().notNull(),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
    /**
     * When the version shown last went through it: a version shown again goes on by the one of
     * its following messages shown last. `null` until then.
     */
    visitedAt: integer({ mode: 'timestamp_ms' }),
  },
  (table) => [
    index('messages_conversation_index').on(table.conversationId),
    index('messages_status_index').on(table.status),
  ],
);
