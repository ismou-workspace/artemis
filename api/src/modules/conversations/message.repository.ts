import type { AnswerStatus } from '@ismou-workspace/artemis-contracts';
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import type { ArtemisDatabase } from '../../database/artemis-database';
import { createMessageSearchRepository } from '../search/message-search.repository';
import { messageSearchEntries } from '../search/message-search-entry.entity';
import { messageSearchText } from '../search/message-search-text';
import { messages } from './message.entity';
import type { AnswerContent, PersonContent } from './message-content';

interface MessageRecordBase {
  id: string;
  conversationId: string;
  parentId: string | null;
  createdAt: Date;
  /** When the version shown last went through it. */
  visitedAt: Date | null;
}

/** A person's message, as stored. */
export interface PersonMessageRecord extends MessageRecordBase {
  author: 'person';
  content: PersonContent;
}

/** An answer, as stored. */
export interface AnswerRecord extends MessageRecordBase {
  author: 'assistant';
  model: string;
  status: AnswerStatus;
  error: string | null;
  content: AnswerContent;
}

export type MessageRecord = PersonMessageRecord | AnswerRecord;

/** Where an answer stands, as its turn records it. */
export type AnswerChanges = Partial<Pick<AnswerRecord, 'status' | 'error' | 'content'>>;

type MessageRow = typeof messages.$inferSelect;

function toRecord(row: MessageRow): MessageRecord {
  const base = {
    id: row.id,
    conversationId: row.conversationId,
    parentId: row.parentId,
    createdAt: row.createdAt,
    visitedAt: row.visitedAt,
  };
  if (row.author === 'person') {
    return { ...base, author: 'person', content: row.content as PersonContent };
  }
  return {
    ...base,
    author: 'assistant',
    model: row.model ?? '',
    status: row.status ?? 'failed',
    error: row.error,
    content: row.content as AnswerContent,
  };
}

/**
 * The messages, each kept in the search index (`message_search`) as it is written, changed and
 * deleted.
 */
export function createMessageRepository(database: ArtemisDatabase) {
  const search = createMessageSearchRepository(database);
  const index = (
    message: Pick<MessageRecord, 'id' | 'conversationId'> &
      (Pick<PersonMessageRecord, 'author' | 'content'> | Pick<AnswerRecord, 'author' | 'content'>),
  ) =>
    search.replace({
      id: message.id,
      conversationId: message.conversationId,
      text: messageSearchText(message),
    });

  return {
    createPerson(
      message: Pick<PersonMessageRecord, 'conversationId' | 'parentId' | 'content'>,
    ): PersonMessageRecord {
      return database.transaction(() => {
        const row = database
          .insert(messages)
          .values({ ...message, author: 'person', createdAt: new Date() })
          .returning()
          .get();
        const record: PersonMessageRecord = {
          ...message,
          id: row.id,
          author: 'person',
          createdAt: row.createdAt,
          visitedAt: null,
        };
        index(record);
        return record;
      });
    },

    /** An answer about to be written. */
    createAnswer(
      answer: Pick<AnswerRecord, 'conversationId' | 'parentId' | 'model'>,
    ): AnswerRecord {
      const content: AnswerContent = { steps: [] };
      const row = database
        .insert(messages)
        .values({
          ...answer,
          author: 'assistant',
          status: 'running',
          content,
          createdAt: new Date(),
        })
        .returning()
        .get();
      return {
        ...answer,
        id: row.id,
        author: 'assistant',
        status: 'running',
        error: null,
        content,
        createdAt: row.createdAt,
        visitedAt: null,
      };
    },

    updatePerson(messageId: string, content: PersonContent): void {
      database.transaction(() => {
        const row = database
          .update(messages)
          .set({ content })
          .where(and(eq(messages.id, messageId), eq(messages.author, 'person')))
          .returning({ conversationId: messages.conversationId })
          .get();
        if (row) index({ ...row, id: messageId, author: 'person', content });
      });
    },

    updateAnswer(messageId: string, changes: AnswerChanges): void {
      database.transaction(() => {
        const row = database
          .update(messages)
          .set(changes)
          .where(and(eq(messages.id, messageId), eq(messages.author, 'assistant')))
          .returning({ conversationId: messages.conversationId })
          .get();
        if (row && changes.content) {
          index({ ...row, id: messageId, author: 'assistant', content: changes.content });
        }
      });
    },

    /** Every message of the conversation, every version, oldest first. */
    listByConversation(conversationId: string): MessageRecord[] {
      return database
        .select()
        .from(messages)
        .where(eq(messages.conversationId, conversationId))
        .orderBy(asc(messages.createdAt))
        .all()
        .map(toRecord);
    },

    /** Where each message hangs, without its content: enough for the tree of its versions. */
    nodesByConversation(
      conversationId: string,
    ): Pick<MessageRecord, 'id' | 'parentId' | 'visitedAt'>[] {
      return database
        .select({ id: messages.id, parentId: messages.parentId, visitedAt: messages.visitedAt })
        .from(messages)
        .where(eq(messages.conversationId, conversationId))
        .orderBy(asc(messages.createdAt))
        .all();
    },

    /** The version shown goes through these messages now. */
    markVisited(messageIds: readonly string[], at = new Date()): void {
      if (messageIds.length === 0) return;
      database
        .update(messages)
        .set({ visitedAt: at })
        .where(inArray(messages.id, [...messageIds]))
        .run();
    },

    /**
     * Answers still `running` from before the server started: nothing writes them anymore.
     * They keep what was saved of them, failed with `error`.
     */
    failRunning(error: string): number {
      return database
        .update(messages)
        .set({ status: 'failed', error })
        .where(eq(messages.status, 'running'))
        .run().changes;
    },

    deleteByConversation(conversationId: string): void {
      database.transaction(() => {
        database.delete(messages).where(eq(messages.conversationId, conversationId)).run();
        search.deleteByConversation(conversationId);
      });
    },

    /**
     * Puts in the search index the messages it lacks: those written before it existed. Returns
     * how many.
     */
    indexMissing(): number {
      return database.transaction(() => {
        const rows = database
          .select({ message: messages })
          .from(messages)
          .leftJoin(messageSearchEntries, eq(messageSearchEntries.messageId, messages.id))
          .where(isNull(messageSearchEntries.id))
          .all();
        for (const { message } of rows) index(toRecord(message));
        return rows.length;
      });
    },
  };
}

export type MessageRepository = ReturnType<typeof createMessageRepository>;
