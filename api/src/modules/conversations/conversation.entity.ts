import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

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
    /**
     * The random name of the tag its system context is written under (`<system_context_…>`), given
     * when it starts; `null` for a conversation started before there was one.
     */
    secret: text(),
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
