import { randomUUID } from 'node:crypto';
import type { ToolUnion } from '@anthropic-ai/sdk/resources/messages';
import type { Effort } from '@ismou-workspace/artemis-contracts';
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * The conversations of every account. Its messages form a tree (each one follows its parent):
 * editing a message or writing an answer again adds a version beside it, and `activeLeafId`
 * names the version shown.
 */
export const conversations = sqliteTable(
  'conversations',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    /** Account id (OIDC `sub`) of its owner. */
    accountId: text().notNull(),
    /** Named after its first message; `null` until then. */
    title: text(),
    /** The project it belongs to (`projects.id`), if any. */
    projectId: text(),
    /** The effort of its latest answer, which the next one keeps unless told otherwise. */
    effort: text().$type<Effort>().notNull(),
    /**
     * What Claude is told before every message, written once when the conversation starts:
     * Claude checks its earlier reasoning against everything that came before it, so neither
     * this nor `tools` ever changes afterwards.
     */
    systemPrompt: text().notNull(),
    /** The tools Claude is given, in every request of the conversation, exactly as at its start. */
    tools: text({ mode: 'json' }).$type<ToolUnion[]>().notNull(),
    /** The last message of the version shown (`messages.id`). */
    activeLeafId: text(),
    /**
     * Its code execution container at Anthropic, once Claude ran code: its files stay from one
     * message to the next (30 days at most; a new one replaces it then).
     */
    containerId: text(),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [
    index('conversations_account_updated_index').on(table.accountId, table.updatedAt),
    index('conversations_project_index').on(table.projectId),
  ],
);
