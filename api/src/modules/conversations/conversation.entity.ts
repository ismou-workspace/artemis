import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import type { ChatTool } from '../chat/chat-tools';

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
    /** The account's main conversation, the one the assistant's page shows: one per account. */
    isMain: integer({ mode: 'boolean' }).notNull().default(false),
    /** Its model, `provider:id` (`ModelOption.ref`), kept from its start; `null` before there were several: Melious's GLM. */
    model: text(),
    /** What the model is told before every message, written once when the conversation starts. */
    systemPrompt: text().notNull(),
    /**
     * The random name of the tag its system context is written under (`<system_context_…>`), given
     * when it starts; `null` for a conversation started before there was one.
     */
    secret: text(),
    /** The tools given to Melious, exactly as at the conversation's start. */
    tools: text({ mode: 'json' }).$type<ChatTool[]>().notNull(),
    /** The account's skills selected when the conversation started. */
    skills: text({ mode: 'json' }).$type<string[]>().notNull().default([]),
    /** The last message of the version shown (`messages.id`). */
    activeLeafId: text(),
    /** An answer ended while no page followed it, and no page showed it since. */
    unread: integer({ mode: 'boolean' }).notNull().default(false),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [
    index('conversations_account_updated_index').on(table.accountId, table.updatedAt),
    uniqueIndex('conversations_main_per_account').on(table.accountId).where(sql`is_main = 1`),
  ],
);
