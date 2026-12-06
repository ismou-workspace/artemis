import type { ConversationFile } from '@ismou-workspace/artemis-contracts';
import { and, desc, eq, inArray, isNull, lt, type SQL } from 'drizzle-orm';
import type { ArtemisDatabase } from '../../database/artemis-database';
import { conversationFiles } from './conversation-file.entity';

/** A file of a conversation, with where it is stored and whose it is. */
export interface ConversationFileRecord extends ConversationFile {
  accountId: string;
  conversationId: string | null;
  storedFileId: string;
  claudeFileId: string | null;
  createdAt: Date;
}

export type NewConversationFile = Omit<ConversationFileRecord, 'id' | 'createdAt'>;

/** Where the content of a deleted file lies, to delete it there too. */
export interface DeletedFile {
  storedFileId: string;
  claudeFileId: string | null;
}

type ConversationFileRow = typeof conversationFiles.$inferSelect;

function toRecord(row: ConversationFileRow): ConversationFileRecord {
  return { ...row };
}

export function createConversationFileRepository(database: ArtemisDatabase) {
  /** Deletes the selected files, returning where their contents lie, to delete them there. */
  function deleteWhere(where: SQL | undefined): DeletedFile[] {
    return database
      .delete(conversationFiles)
      .where(where)
      .returning({
        storedFileId: conversationFiles.storedFileId,
        claudeFileId: conversationFiles.claudeFileId,
      })
      .all();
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

    /** The conversation's latest file named `name`. */
    findByName(conversationId: string, name: string): ConversationFileRecord | undefined {
      const row = database
        .select()
        .from(conversationFiles)
        .where(
          and(
            eq(conversationFiles.conversationId, conversationId),
            eq(conversationFiles.name, name),
          ),
        )
        .orderBy(desc(conversationFiles.createdAt))
        .get();
      return row && toRecord(row);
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

    /** Records the file's copy in Claude's Files API. */
    setClaudeFileId(fileId: string, claudeFileId: string): void {
      database
        .update(conversationFiles)
        .set({ claudeFileId })
        .where(eq(conversationFiles.id, fileId))
        .run();
    },

    deleteByConversation(conversationId: string): DeletedFile[] {
      return deleteWhere(eq(conversationFiles.conversationId, conversationId));
    },

    deleteOwnedBy(accountId: string): DeletedFile[] {
      return deleteWhere(eq(conversationFiles.accountId, accountId));
    },

    /** Files attached to no message since before `before`: an upload people gave up on. */
    deleteUnlinked(before: Date): DeletedFile[] {
      return deleteWhere(
        and(isNull(conversationFiles.conversationId), lt(conversationFiles.createdAt, before)),
      );
    },
  };
}

export type ConversationFileRepository = ReturnType<typeof createConversationFileRepository>;
