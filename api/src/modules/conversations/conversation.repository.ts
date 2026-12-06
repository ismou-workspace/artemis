import type { Tool } from '@anthropic-ai/sdk/resources/messages';
import type { ConversationSummary, Effort } from '@ismou-workspace/artemis-contracts';
import { and, desc, eq, isNotNull, isNull, lt, ne, or } from 'drizzle-orm';
import type { ArtemisDatabase } from '../../database/artemis-database';
import { conversations } from './conversation.entity';

/** A conversation, as stored. */
export interface ConversationRecord {
  id: string;
  accountId: string;
  title: string | null;
  effort: Effort;
  systemPrompt: string;
  tools: Tool[];
  activeLeafId: string | null;
  memorizedLeafId: string | null;
  sandboxId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type NewConversation = Pick<
  ConversationRecord,
  'accountId' | 'effort' | 'systemPrompt' | 'tools'
>;

export type ConversationChanges = Partial<
  Pick<
    ConversationRecord,
    'title' | 'effort' | 'activeLeafId' | 'memorizedLeafId' | 'sandboxId' | 'updatedAt'
  >
>;

export function toConversationSummary(record: ConversationRecord): ConversationSummary {
  return { id: record.id, title: record.title, updatedAt: record.updatedAt.toISOString() };
}

export function createConversationRepository(database: ArtemisDatabase) {
  return {
    create(conversation: NewConversation): ConversationRecord {
      const now = new Date();
      return database
        .insert(conversations)
        .values({ ...conversation, createdAt: now, updatedAt: now })
        .returning()
        .get();
    },

    find(conversationId: string): ConversationRecord | undefined {
      return database
        .select()
        .from(conversations)
        .where(eq(conversations.id, conversationId))
        .get();
    },

    /** The account's conversations, latest first. */
    listByAccount(accountId: string): ConversationRecord[] {
      return database
        .select()
        .from(conversations)
        .where(eq(conversations.accountId, accountId))
        .orderBy(desc(conversations.updatedAt))
        .all();
    },

    /** Conversations idle since before `idleBefore` whose version shown memory hasn't kept. */
    listToMemorize(idleBefore: Date): ConversationRecord[] {
      return database
        .select()
        .from(conversations)
        .where(
          and(
            isNotNull(conversations.activeLeafId),
            lt(conversations.updatedAt, idleBefore),
            or(
              isNull(conversations.memorizedLeafId),
              ne(conversations.memorizedLeafId, conversations.activeLeafId),
            ),
          ),
        )
        .all();
    },

    update(conversationId: string, changes: ConversationChanges): void {
      database.update(conversations).set(changes).where(eq(conversations.id, conversationId)).run();
    },

    delete(conversationId: string): void {
      database.delete(conversations).where(eq(conversations.id, conversationId)).run();
    },
  };
}

export type ConversationRepository = ReturnType<typeof createConversationRepository>;
