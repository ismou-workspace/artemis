import { randomUUID } from 'node:crypto';
import type { AnswerStatus, Effort, EffortLevel } from '@ismou-workspace/artemis-contracts';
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
    /** Answers only: the effort it was asked with. */
    effort: text().$type<Effort>(),
    /** Answers only: the level it was written at, once decided (`auto` picks one). */
    effortLevel: text().$type<EffortLevel>(),
    /** Answers only. */
    status: text().$type<AnswerStatus>(),
    /** Answers only: why it failed, when it did. */
    error: text(),
    /** `PersonContent` for a person's message, `AnswerContent` for an answer. */
    content: text({ mode: 'json' }).$type<PersonContent | AnswerContent>().notNull(),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [
    index('messages_conversation_index').on(table.conversationId),
    index('messages_status_index').on(table.status),
  ],
);
