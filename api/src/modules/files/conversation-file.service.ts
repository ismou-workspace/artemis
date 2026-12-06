import type { CoreStorageClient } from '@ismou-workspace/app-server';
import {
  type ConversationFile,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS,
} from '@ismou-workspace/artemis-contracts';
import { MAX_STORED_FILE_BYTES } from '@ismou-workspace/contracts';
import type { Logger } from '@ismou-workspace/server-kit';
import { uploadTooLarge } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import type { ClaudeFiles } from '../chat/claude-files';
import type {
  ConversationFileRecord,
  ConversationFileRepository,
  DeletedFile,
} from './conversation-file.repository';

/** How long an attachment waits for its message before it goes. */
export const UNLINKED_FILE_TTL_MS = 24 * 60 * 60 * 1000;

const FALLBACK_NAME = 'file';
const MAX_NAME_LENGTH = 255;
const NO_TYPE = 'application/octet-stream';

const notFound = () => new HTTPException(404, { message: 'File not found.' });

/** A file's own name: the end of a path some browsers send, without control characters. */
export function fileNameOf(sentName: string): string {
  const name = (sentName.split(/[/\\]/).at(-1) ?? '')
    .replace(/\p{Cc}/gu, '')
    .trim()
    .slice(0, MAX_NAME_LENGTH);
  return name || FALLBACK_NAME;
}

export function toConversationFile(record: ConversationFileRecord): ConversationFile {
  return {
    id: record.id,
    name: record.name,
    contentType: record.contentType,
    size: record.size,
    origin: record.origin,
  };
}

/** A file the assistant made (with its code execution tool, or drawn), kept with its conversation. */
export interface MadeFile {
  accountId: string;
  conversationId: string;
  /** The file in Claude's Files API, when it made it there. */
  claudeFileId: string | null;
  name: string;
  contentType: string;
  content: Uint8Array;
}

export interface ConversationFileServiceOptions {
  files: ConversationFileRepository;
  /** Every file's content is a private file of this app on the core storage. */
  storage: Pick<CoreStorageClient, 'upload' | 'read' | 'delete'>;
  claudeFiles: Pick<ClaudeFiles, 'forget'>;
  logger: Logger;
}

/**
 * The files of conversations: people attach them before sending their message, the assistant
 * makes others. Each lies on the core storage, read back for its owner only, and in Claude's
 * Files API once Claude was given it (or made it).
 */
export function createConversationFileService({
  files,
  storage,
  claudeFiles,
  logger,
}: ConversationFileServiceOptions) {
  /** Deletes deleted files' contents; one that can't be deleted now stays there, logged. */
  async function discard(deleted: readonly DeletedFile[]): Promise<void> {
    const stored = deleted.map((file) => file.storedFileId);
    const [results] = await Promise.all([
      Promise.allSettled(stored.map((id) => storage.delete(id))),
      claudeFiles.forget(deleted.map((file) => file.claudeFileId)),
    ]);
    for (const [index, result] of results.entries()) {
      if (result.status === 'rejected') {
        logger.warn(
          { err: result.reason, storedFileId: stored[index] },
          'A stored file could not be deleted.',
        );
      }
    }
  }

  async function store(
    file: Blob,
    record: Omit<ConversationFileRecord, 'id' | 'createdAt' | 'storedFileId' | 'size'>,
  ): Promise<ConversationFileRecord> {
    const stored = await storage.upload({ file, visibility: 'private' });
    return files.create({ ...record, storedFileId: stored.id, size: stored.size });
  }

  function getOwned(accountId: string, fileId: string): ConversationFileRecord {
    const record = files.find(fileId);
    if (!record || record.accountId !== accountId) throw notFound();
    return record;
  }

  return {
    /** A file people attach to their next message: it waits for it a day. */
    async upload(accountId: string, file: File): Promise<ConversationFile> {
      if (file.size > MAX_ATTACHMENT_BYTES) throw uploadTooLarge(MAX_ATTACHMENT_BYTES);
      const record = await store(file, {
        accountId,
        conversationId: null,
        name: fileNameOf(file.name),
        contentType: file.type || NO_TYPE,
        claudeFileId: null,
        origin: 'person',
      });
      return toConversationFile(record);
    },

    /** A file the assistant made, kept in its conversation. */
    async keep(file: MadeFile): Promise<ConversationFile> {
      if (file.content.byteLength > MAX_STORED_FILE_BYTES) {
        throw uploadTooLarge(MAX_STORED_FILE_BYTES);
      }
      const record = await store(
        new Blob([Buffer.from(file.content)], { type: file.contentType }),
        {
          accountId: file.accountId,
          conversationId: file.conversationId,
          claudeFileId: file.claudeFileId,
          name: fileNameOf(file.name),
          contentType: file.contentType || NO_TYPE,
          origin: 'assistant',
        },
      );
      return toConversationFile(record);
    },

    /** Records the attachment's copy in Claude's Files API, once Claude was given it. */
    setClaudeFileId(fileId: string, claudeFileId: string): void {
      files.setClaudeFileId(fileId, claudeFileId);
    },

    /** The conversation's latest file named `name`: one the assistant made, or an attachment. */
    findByName(conversationId: string, name: string): ConversationFileRecord | undefined {
      return files.findByName(conversationId, name);
    },

    /**
     * `name`, or, when the conversation has a file of that name, the first free one numbered
     * before its extension (`fox-2.png`).
     */
    freeName(conversationId: string, name: string): string {
      const own = fileNameOf(name);
      const dot = own.lastIndexOf('.');
      const [stem, extension] = dot > 0 ? [own.slice(0, dot), own.slice(dot)] : [own, ''];
      let candidate = own;
      for (let number = 2; files.findByName(conversationId, candidate); number++) {
        candidate = `${stem}-${number}${extension}`;
      }
      return candidate;
    },

    /**
     * The files a message carries, in its order: the account's own, attached by people, waiting
     * for a message or already in this conversation (a message edited keeps its files).
     * `conversationId` is `null` for a conversation about to start.
     */
    attachable(
      accountId: string,
      conversationId: string | null,
      fileIds: readonly string[],
    ): ConversationFileRecord[] {
      const unique = [...new Set(fileIds)];
      if (unique.length > MAX_ATTACHMENTS) {
        throw new HTTPException(400, {
          message: `A message carries at most ${MAX_ATTACHMENTS} files.`,
        });
      }
      const found = new Map(files.findMany(unique).map((record) => [record.id, record]));
      return unique.map((fileId) => {
        const record = found.get(fileId);
        const usable =
          record?.accountId === accountId &&
          record.origin === 'person' &&
          (record.conversationId === null || record.conversationId === conversationId);
        if (!record || !usable) {
          throw new HTTPException(400, { message: 'An attached file is not available.' });
        }
        return record;
      });
    },

    /** Attaches files checked with `attachable` to their conversation. */
    link(fileIds: readonly string[], conversationId: string): void {
      files.link(fileIds, conversationId);
    },

    /** Files by id, whoever's: for messages already checked. */
    findMany(fileIds: readonly string[]): ConversationFileRecord[] {
      return files.findMany(fileIds);
    },

    /** The file and its content, for its owner. */
    async read(accountId: string, fileId: string) {
      const record = getOwned(accountId, fileId);
      return {
        file: toConversationFile(record),
        response: await storage.read(record.storedFileId),
      };
    },

    async content(record: ConversationFileRecord): Promise<Uint8Array> {
      const response = await storage.read(record.storedFileId);
      return new Uint8Array(await response.arrayBuffer());
    },

    async deleteByConversation(conversationId: string): Promise<void> {
      await discard(files.deleteByConversation(conversationId));
    },

    async deleteOwnedBy(accountId: string): Promise<void> {
      await discard(files.deleteOwnedBy(accountId));
    },

    /** Drops attachments that waited a day for their message. */
    async sweepUnlinked(now = Date.now()): Promise<void> {
      await discard(files.deleteUnlinked(new Date(now - UNLINKED_FILE_TTL_MS)));
    },
  };
}

export type ConversationFileService = ReturnType<typeof createConversationFileService>;
