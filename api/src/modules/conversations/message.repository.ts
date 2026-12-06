import type { AnswerStatus, Effort, EffortLevel } from '@ismou-workspace/artemis-contracts';
import { and, asc, eq } from 'drizzle-orm';
import type { ArtemisDatabase } from '../../database/artemis-database';
import { messages } from './message.entity';
import type { AnswerContent, PersonContent } from './message-content';

interface MessageRecordBase {
  id: string;
  conversationId: string;
  parentId: string | null;
  createdAt: Date;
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
  effort: Effort;
  /** The level it is written at, once decided. */
  effortLevel: EffortLevel | null;
  status: AnswerStatus;
  error: string | null;
  content: AnswerContent;
}

export type MessageRecord = PersonMessageRecord | AnswerRecord;

/** Where an answer stands, as its turn records it. */
export type AnswerChanges = Partial<
  Pick<AnswerRecord, 'status' | 'error' | 'content' | 'effortLevel'>
>;

type MessageRow = typeof messages.$inferSelect;

function toRecord(row: MessageRow): MessageRecord {
  const base = {
    id: row.id,
    conversationId: row.conversationId,
    parentId: row.parentId,
    createdAt: row.createdAt,
  };
  if (row.author === 'person') {
    return { ...base, author: 'person', content: row.content as PersonContent };
  }
  return {
    ...base,
    author: 'assistant',
    model: row.model ?? '',
    effort: row.effort ?? 'auto',
    effortLevel: row.effortLevel,
    status: row.status ?? 'failed',
    error: row.error,
    content: row.content as AnswerContent,
  };
}

export function createMessageRepository(database: ArtemisDatabase) {
  return {
    createPerson(
      message: Pick<PersonMessageRecord, 'conversationId' | 'parentId' | 'content'>,
    ): PersonMessageRecord {
      const row = database
        .insert(messages)
        .values({ ...message, author: 'person', createdAt: new Date() })
        .returning()
        .get();
      return { ...message, id: row.id, author: 'person', createdAt: row.createdAt };
    },

    /** An answer about to be written. */
    createAnswer(
      answer: Pick<AnswerRecord, 'conversationId' | 'parentId' | 'model' | 'effort'>,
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
        effortLevel: null,
        status: 'running',
        error: null,
        content,
        createdAt: row.createdAt,
      };
    },

    updatePerson(messageId: string, content: PersonContent): void {
      database
        .update(messages)
        .set({ content })
        .where(and(eq(messages.id, messageId), eq(messages.author, 'person')))
        .run();
    },

    updateAnswer(messageId: string, changes: AnswerChanges): void {
      database
        .update(messages)
        .set(changes)
        .where(and(eq(messages.id, messageId), eq(messages.author, 'assistant')))
        .run();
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
      database.delete(messages).where(eq(messages.conversationId, conversationId)).run();
    },
  };
}

export type MessageRepository = ReturnType<typeof createMessageRepository>;
