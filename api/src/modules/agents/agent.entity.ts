import { randomUUID } from 'node:crypto';
import type { AgentColor, AgentFormId } from '@ismou-workspace/artemis-contracts';
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * The agents of every account: a name, a colour, a form, and the one conversation they hold with
 * the person. The conversation is named by its id from the start, and started by its first message.
 */
export const agents = sqliteTable(
  'agents',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    /** Account id (OIDC `sub`) of its owner. */
    accountId: text().notNull(),
    name: text().notNull(),
    color: text().$type<AgentColor>().notNull(),
    form: text().$type<AgentFormId>().notNull(),
    /** What the agent is told to be and do: the body of its block in the system context. */
    instructions: text().notNull().default(''),
    /** The id of its conversation (`conversations.id`), chosen when the agent is created. */
    conversationId: text().notNull().unique(),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [index('agents_account_index').on(table.accountId)],
);
