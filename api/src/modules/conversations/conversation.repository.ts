import type { ConversationSummary } from '@ismou-workspace/artemis-contracts';
import { and, desc, eq, inArray } from 'drizzle-orm';
import type { ArtemisDatabase } from '../../database/artemis-database';
import type { ChatTool } from '../chat/chat-tools';
import { conversations } from './conversation.entity';

/** A conversation, as stored. */
export interface ConversationRecord {
  id: string;
  accountId: string;
  title: string | null;
  /** The account's main conversation, the one the assistant's page shows. */
  isMain: boolean;
  /** Its model, `provider:id`; `null` before there were several providers (Melious's GLM). */
  model: string | null;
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
  'id' | 'accountId' | 'isMain' | 'model' | 'systemPrompt' | 'secret' | 'tools' | 'skills'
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
    | 'activeLeafId'
    | 'unread'
    | 'skills'
    | 'updatedAt'
  >
>;

export function toConversationListing(record: ConversationRecord): ConversationListing {
  return {
    id: record.id,
    title: record.title,
    isMain: record.isMain,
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
   * deleted): they read the account's conversations again.
   */
  changed?: (accountId: string) => void;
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
      changed(record.accountId);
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

    /** The account's main conversation, if it was created. */
    findMain(accountId: string): ConversationRecord | undefined {
      return database
        .select()
        .from(conversations)
        .where(and(eq(conversations.accountId, accountId), eq(conversations.isMain, true)))
        .get();
    },

    /** Every conversation of the account, its main one included. */
    listByAccount(accountId: string): ConversationRecord[] {
      return database
        .select()
        .from(conversations)
        .where(eq(conversations.accountId, accountId))
        .all();
    },

    /** The account's conversations, latest first. */
    list(accountId: string): ConversationListing[] {
      return database
        .select({
          id: conversations.id,
          title: conversations.title,
          isMain: conversations.isMain,
          updatedAt: conversations.updatedAt,
          unread: conversations.unread,
        })
        .from(conversations)
        .where(eq(conversations.accountId, accountId))
        .orderBy(desc(conversations.updatedAt))
        .all()
        .map((row) => ({ ...row, updatedAt: row.updatedAt.toISOString() }));
    },

    update(conversationId: string, changes: ConversationChanges): void {
      const updated = database
        .update(conversations)
        .set(changes)
        .where(eq(conversations.id, conversationId))
        .returning({ accountId: conversations.accountId })
        .get();
      const shown = Object.keys(changes).some(
        (key) => !UNSHOWN_CHANGES.has(key as keyof ConversationChanges),
      );
      if (updated && shown) changed(updated.accountId);
    },

    delete(conversationId: string): void {
      const deleted = database
        .delete(conversations)
        .where(eq(conversations.id, conversationId))
        .returning({ accountId: conversations.accountId })
        .get();
      if (deleted) changed(deleted.accountId);
    },
  };
}

export type ConversationRepository = ReturnType<typeof createConversationRepository>;
