import type { ConversationSummary, Effort } from '@ismou-workspace/artemis-contracts';
import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import type { ArtemisDatabase } from '../../database/artemis-database';
import type { ChatTool } from '../chat/chat-tools';
import { conversations } from './conversation.entity';

/** A conversation, as stored. */
export interface ConversationRecord {
  id: string;
  accountId: string;
  title: string | null;
  /** The agent whose conversation it is; `null` for an Artemis conversation. */
  agentId: string | null;
  effort: Effort;
  systemPrompt: string;
  /** The secret the system context is tagged with; `null` for a conversation started before it. */
  secret: string | null;
  tools: ChatTool[];
  skills: string[];
  activeLeafId: string | null;
  unread: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type NewConversation = Pick<
  ConversationRecord,
  'id' | 'accountId' | 'agentId' | 'effort' | 'systemPrompt' | 'secret' | 'tools' | 'skills'
>;

/** A conversation as listed: what its summary needs, its answer's state aside. */
export type ConversationListing = Omit<ConversationSummary, 'running'>;

export type ConversationChanges = Partial<
  Pick<
    ConversationRecord,
    | 'title'
    | 'systemPrompt'
    | 'secret'
    | 'tools'
    | 'effort'
    | 'activeLeafId'
    | 'unread'
    | 'skills'
    | 'updatedAt'
  >
>;

/** Whose conversation changed, and whether it is an agent's (the agent's state changes with it). */
export interface ConversationChange {
  accountId: string;
  agentId: string | null;
}

export function toConversationListing(record: ConversationRecord): ConversationListing {
  return {
    id: record.id,
    title: record.title,
    agentId: record.agentId,
    updatedAt: record.updatedAt.toISOString(),
    unread: record.unread,
  };
}

/** What only Artemis reads of a conversation: its clients show none of it. */
const UNSHOWN_CHANGES: ReadonlySet<keyof ConversationChanges> = new Set([
  'systemPrompt',
  'secret',
  'tools',
  'skills',
]);

export interface ConversationRepositoryOptions {
  /**
   * Told each time a conversation changes as its clients show it (started, renamed, answered,
   * deleted): they read the account's conversations again, and its agents when it is an agent's.
   */
  changed?: (change: ConversationChange) => void;
}

export function createConversationRepository(
  database: ArtemisDatabase,
  { changed = () => {} }: ConversationRepositoryOptions = {},
) {
  return {
    create(conversation: NewConversation): ConversationRecord {
      const now = new Date();
      const record = database
        .insert(conversations)
        .values({ ...conversation, createdAt: now, updatedAt: now })
        .returning()
        .get();
      changed({ accountId: record.accountId, agentId: record.agentId });
      return record;
    },

    find(conversationId: string): ConversationRecord | undefined {
      return database
        .select()
        .from(conversations)
        .where(eq(conversations.id, conversationId))
        .get();
    },

    findMany(conversationIds: readonly string[]): ConversationRecord[] {
      if (conversationIds.length === 0) return [];
      return database
        .select()
        .from(conversations)
        .where(inArray(conversations.id, [...conversationIds]))
        .all();
    },

    /** Every conversation of the account, agents' included. */
    listByAccount(accountId: string): ConversationRecord[] {
      return database
        .select()
        .from(conversations)
        .where(eq(conversations.accountId, accountId))
        .all();
    },

    /** The account's Artemis conversations (not an agent's), latest first. */
    listArtemis(accountId: string): ConversationListing[] {
      return database
        .select({
          id: conversations.id,
          title: conversations.title,
          agentId: conversations.agentId,
          updatedAt: conversations.updatedAt,
          unread: conversations.unread,
        })
        .from(conversations)
        .where(and(eq(conversations.accountId, accountId), isNull(conversations.agentId)))
        .orderBy(desc(conversations.updatedAt))
        .all()
        .map((row) => ({ ...row, updatedAt: row.updatedAt.toISOString() }));
    },

    update(conversationId: string, changes: ConversationChanges): void {
      const updated = database
        .update(conversations)
        .set(changes)
        .where(eq(conversations.id, conversationId))
        .returning({ accountId: conversations.accountId, agentId: conversations.agentId })
        .get();
      const shown = Object.keys(changes).some(
        (key) => !UNSHOWN_CHANGES.has(key as keyof ConversationChanges),
      );
      if (updated && shown) changed(updated);
    },

    delete(conversationId: string): void {
      const deleted = database
        .delete(conversations)
        .where(eq(conversations.id, conversationId))
        .returning({ accountId: conversations.accountId, agentId: conversations.agentId })
        .get();
      if (deleted) changed(deleted);
    },
  };
}

export type ConversationRepository = ReturnType<typeof createConversationRepository>;
