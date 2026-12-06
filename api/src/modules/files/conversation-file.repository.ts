import type { ConversationFile } from '@ismou-workspace/artemis-contracts';
import { and, eq, inArray, isNull, lt, type SQL } from 'drizzle-orm';
import type { ArtemisDatabase } from '../../database/artemis-database';
import { conversationFiles } from './conversation-file.entity';

/** A file of a conversation, with where it is stored and whose it is. */
export interface ConversationFileRecord extends ConversationFile {
  accountId: string;
  conversationId: string | null;
  storedFileId: string;
  createdAt: Date;
}

export type NewConversationFile = Omit<ConversationFileRecord, 'id' | 'createdAt'>;

type ConversationFileRow = typeof conversationFiles.$inferSelect;

function toRecord(row: ConversationFileRow): ConversationFileRecord {
  return { ...row };
}

export function createConversationFileRepository(database: ArtemisDatabase) {
  /** Deletes the selected files, returning their stored contents to delete on the core. */
  function deleteWhere(where: SQL | undefined): string[] {
    return database
      .delete(conversationFiles)
      .where(where)
      .returning({ storedFileId: conversationFiles.storedFileId })
      .all()
      .map((row) => row.storedFileId);
  }

  return {
    create(file: NewConversationFile): ConversationFileRecord {
      const row = database
        .insert(conversationFiles)
        .values({ ...file, createdAt: new Date() })
        .returning()
        .get();
      return toRecord(row);
    },

    find(fileId: string): ConversationFileRecord | undefined {
      const row = database
        .select()
        .from(conversationFiles)
        .where(eq(conversationFiles.id, fileId))
        .get();
      return row && toRecord(row);
    },

    /** The files among `fileIds` that exist, in any order. */
    findMany(fileIds: readonly string[]): ConversationFileRecord[] {
      if (fileIds.length === 0) return [];
      return database
        .select()
        .from(conversationFiles)
        .where(inArray(conversationFiles.id, [...fileIds]))
        .all()
        .map(toRecord);
    },

    /** Attaches files waiting for their message to a conversation. */
    link(fileIds: readonly string[], conversationId: string): void {
      if (fileIds.length === 0) return;
      database
        .update(conversationFiles)
        .set({ conversationId })
        .where(
          and(
            inArray(conversationFiles.id, [...fileIds]),
            isNull(conversationFiles.conversationId),
          ),
        )
        .run();
    },

    deleteByConversation(conversationId: string): string[] {
      return deleteWhere(eq(conversationFiles.conversationId, conversationId));
    },

    deleteOwnedBy(accountId: string): string[] {
      return deleteWhere(eq(conversationFiles.accountId, accountId));
    },

    /** Files attached to no message since before `before`: an upload people gave up on. */
    deleteUnlinked(before: Date): string[] {
      return deleteWhere(
        and(isNull(conversationFiles.conversationId), lt(conversationFiles.createdAt, before)),
      );
    },
  };
}

export type ConversationFileRepository = ReturnType<typeof createConversationFileRepository>;
