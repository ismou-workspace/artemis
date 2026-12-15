import type { AgentColor, AgentFormId } from '@ismou-workspace/artemis-contracts';
import { and, count, eq } from 'drizzle-orm';
import type { ArtemisDatabase } from '../../database/artemis-database';
import { agents } from './agent.entity';

/** An agent, as stored. */
export interface AgentRecord {
  id: string;
  accountId: string;
  name: string;
  color: AgentColor;
  form: AgentFormId;
  instructions: string;
  conversationId: string;
  createdAt: Date;
  updatedAt: Date;
}

export type NewAgent = Pick<
  AgentRecord,
  'accountId' | 'name' | 'color' | 'form' | 'instructions' | 'conversationId'
>;

export type AgentChanges = Partial<
  Pick<AgentRecord, 'name' | 'color' | 'form' | 'instructions' | 'updatedAt'>
>;

export interface AgentRepositoryOptions {
  /** Told each time an account's agents change: they are read again. */
  changed?: (accountId: string) => void;
}

export function createAgentRepository(
  database: ArtemisDatabase,
  { changed = () => {} }: AgentRepositoryOptions = {},
) {
  return {
    create(agent: NewAgent): AgentRecord {
      const now = new Date();
      const record = database
        .insert(agents)
        .values({ ...agent, createdAt: now, updatedAt: now })
        .returning()
        .get();
      changed(record.accountId);
      return record;
    },

    /** One of the account's agents. */
    find(accountId: string, agentId: string): AgentRecord | undefined {
      return database
        .select()
        .from(agents)
        .where(and(eq(agents.id, agentId), eq(agents.accountId, accountId)))
        .get();
    },

    /** The agent holding a conversation, whoever owns it. */
    findByConversation(conversationId: string): AgentRecord | undefined {
      return database.select().from(agents).where(eq(agents.conversationId, conversationId)).get();
    },

    countOf(accountId: string): number {
      return (
        database
          .select({ total: count() })
          .from(agents)
          .where(eq(agents.accountId, accountId))
          .get()?.total ?? 0
      );
    },

    listOf(accountId: string): AgentRecord[] {
      return database.select().from(agents).where(eq(agents.accountId, accountId)).all();
    },

    update(agentId: string, changes: AgentChanges): void {
      const updated = database
        .update(agents)
        .set(changes)
        .where(eq(agents.id, agentId))
        .returning({ accountId: agents.accountId })
        .get();
      if (updated) changed(updated.accountId);
    },

    delete(agentId: string): void {
      const deleted = database
        .delete(agents)
        .where(eq(agents.id, agentId))
        .returning({ accountId: agents.accountId })
        .get();
      if (deleted) changed(deleted.accountId);
    },

    /** The account is gone: so are its agents. */
    deleteOwnedBy(accountId: string): void {
      database.delete(agents).where(eq(agents.accountId, accountId)).run();
    },
  };
}

export type AgentRepository = ReturnType<typeof createAgentRepository>;
