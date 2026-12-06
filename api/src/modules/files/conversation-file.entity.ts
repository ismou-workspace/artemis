import { randomUUID } from 'node:crypto';
import type { ConversationFile } from '@ismou-workspace/artemis-contracts';
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * The files of conversations, each a private file of the core storage: those people attach,
 * and those the assistant makes with its code execution tool.
 */
export const conversationFiles = sqliteTable(
  'conversation_files',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    /** Account id (OIDC `sub`) of the owner of its conversation. */
    accountId: text().notNull(),
    /** `null` while it waits for the message it is attached to. */
    conversationId: text(),
    /** Its content on the core storage. */
    storedFileId: text().notNull(),
    /**
     * Its copy in Claude's Files API: the file Claude made, or an attachment once given to
     * Claude. It goes with the file.
     */
    claudeFileId: text(),
    name: text().notNull(),
    contentType: text().notNull(),
    /** In bytes. */
    size: integer().notNull(),
    origin: text().$type<ConversationFile['origin']>().notNull(),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [
    index('conversation_files_account_index').on(table.accountId),
    index('conversation_files_conversation_index').on(table.conversationId),
  ],
);
