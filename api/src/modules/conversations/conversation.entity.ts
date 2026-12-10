import { randomUUID } from 'node:crypto';
import type { ChatTool } from '../chat/chat-tools';
import type { Effort, TemporaryMode } from '@ismou-workspace/artemis-contracts';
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
    /** What Melious is told before every message, written once when the conversation starts. */
    systemPrompt: text().notNull(),
    /** The tools given to Melious, exactly as at the conversation's start. */
    tools: text({ mode: 'json' }).$type<ChatTool[]>().notNull(),
    /** The account's skills selected when the conversation started. */
    skills: text({ mode: 'json' }).$type<string[]>().notNull().default([]),
    /** How it is temporary: kept out of the list and of memory; `null` for one kept. */
    temporary: text().$type<TemporaryMode>(),
    /** When a page last showed it, temporary: an hour later without one, it is deleted. */
    keptAliveAt: integer({ mode: 'timestamp_ms' }),
    /** The last message of the version shown (`messages.id`). */
    activeLeafId: text(),
    /** An answer ended while no page followed it, and no page showed it since. */
    unread: integer({ mode: 'boolean' }).notNull().default(false),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [
    index('conversations_account_updated_index').on(table.accountId, table.updatedAt),
    index('conversations_project_index').on(table.projectId),
    index('conversations_temporary_index').on(table.temporary, table.keptAliveAt),
  ],
);
