import type { SkillParams, ToolUnion } from '@anthropic-ai/sdk/resources/messages';
import type {
  ConversationSummary,
  Effort,
  TemporaryMode,
} from '@ismou-workspace/artemis-contracts';
import { and, desc, eq, isNotNull, isNull, lt } from 'drizzle-orm';
import type { ArtemisDatabase } from '../../database/artemis-database';
import { conversations } from './conversation.entity';

/** A conversation, as stored. */
export interface ConversationRecord {
  id: string;
  accountId: string;
  title: string | null;
  projectId: string | null;
  effort: Effort;
  systemPrompt: string;
  tools: ToolUnion[];
  skills: SkillParams[];
  temporary: TemporaryMode | null;
  keptAliveAt: Date | null;
  activeLeafId: string | null;
  unread: boolean;
  containerId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type NewConversation = Pick<
  ConversationRecord,
  'id' | 'accountId' | 'projectId' | 'effort' | 'systemPrompt' | 'tools' | 'skills' | 'temporary'
>;

/** A conversation as listed: what its summary needs, its answer's state aside. */
export type ConversationListing = Omit<ConversationSummary, 'running'>;

export type ConversationChanges = Partial<
  Pick<
    ConversationRecord,
    | 'title'
    | 'projectId'
    | 'effort'
    | 'activeLeafId'
    | 'unread'
    | 'containerId'
    | 'skills'
    | 'keptAliveAt'
    | 'updatedAt'
  >
>;

export function toConversationListing(record: ConversationRecord): ConversationListing {
  return {
    id: record.id,
    title: record.title,
    projectId: record.projectId,
    temporary: record.temporary,
    updatedAt: record.updatedAt.toISOString(),
    unread: record.unread,
  };
}

/** What only Artemis reads of a conversation: its clients show none of it. */
const UNSHOWN_CHANGES: ReadonlySet<keyof ConversationChanges> = new Set([
  'containerId',
  'skills',
  'keptAliveAt',
]);

export interface ConversationRepositoryOptions {
  /**
   * Told each time an account's conversations change as its clients show them (a conversation
   * started, renamed, moved, answered, deleted): they read them again.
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
        .values({
          ...conversation,
          keptAliveAt: conversation.temporary ? now : null,
          createdAt: now,
          updatedAt: now,
        })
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

    /** The account's conversations, latest first: the temporary ones too. */
    listByAccount(accountId: string): ConversationRecord[] {
      return database
        .select()
        .from(conversations)
        .where(eq(conversations.accountId, accountId))
        .orderBy(desc(conversations.updatedAt))
        .all();
    },

    /** The account's conversations kept (not the temporary ones), latest first. */
    listKept(accountId: string): ConversationListing[] {
      return database
        .select({
          id: conversations.id,
          title: conversations.title,
          projectId: conversations.projectId,
          temporary: conversations.temporary,
          updatedAt: conversations.updatedAt,
          unread: conversations.unread,
        })
        .from(conversations)
        .where(and(eq(conversations.accountId, accountId), isNull(conversations.temporary)))
        .orderBy(desc(conversations.updatedAt))
        .all()
        .map((row) => ({ ...row, updatedAt: row.updatedAt.toISOString() }));
    },

    /** The temporary conversations no page showed since `before`. */
    listLeftTemporary(before: Date): ConversationRecord[] {
      return database
        .select()
        .from(conversations)
        .where(and(isNotNull(conversations.temporary), lt(conversations.keptAliveAt, before)))
        .all();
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

    /** Takes the project's conversations out of it: the project is deleted. */
    clearProject(projectId: string): void {
      const cleared = database
        .update(conversations)
        .set({ projectId: null })
        .where(eq(conversations.projectId, projectId))
        .returning({ accountId: conversations.accountId })
        .all();
      for (const accountId of new Set(cleared.map((row) => row.accountId))) changed(accountId);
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
