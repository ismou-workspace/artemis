import {
  type Conversation,
  type ConversationFile,
  type ConversationSummary,
  type ConversationUpdate,
  type Message,
  TEMPORARY_CONVERSATION_TTL_MS,
} from '@ismou-workspace/artemis-contracts';
import { HTTPException } from 'hono/http-exception';
import type { TurnRegistry } from '../chat/turn-registry';
import {
  type ConversationFileService,
  toConversationFile,
} from '../files/conversation-file.service';
import type { ProjectService } from '../projects/project.service';
import { answerParts } from './answer-parts';
import {
  type ConversationRecord,
  type ConversationRepository,
  toConversationSummary,
} from './conversation.repository';
import type { MessageRecord, MessageRepository } from './message.repository';
import { createMessageTree } from './message-tree';

export const conversationNotFound = () =>
  new HTTPException(404, { message: 'Conversation not found.' });

export const turnRunning = () =>
  new HTTPException(409, { message: 'An answer is being written: wait for it, or stop it.' });

export interface ConversationServiceOptions {
  conversations: ConversationRepository;
  messages: MessageRepository;
  files: Pick<ConversationFileService, 'findMany' | 'deleteByConversation'>;
  turns: Pick<TurnRegistry, 'isRunning' | 'stop'>;
  projects: Pick<ProjectService, 'getOwned'>;
}

/**
 * The conversations of each account, read and arranged by their owner only: the version
 * shown, renamed, moved into a project or out of it, deleted with their files; temporary ones
 * deleted once no page showed them for an hour. (Their code execution container expires at
 * Anthropic on its own.)
 */
export function createConversationService({
  conversations,
  messages,
  files,
  turns,
  projects,
}: ConversationServiceOptions) {
  function getRecord(accountId: string, conversationId: string): ConversationRecord {
    const record = conversations.find(conversationId);
    if (!record || record.accountId !== accountId) throw conversationNotFound();
    return record;
  }

  /** The conversation as its owner sees it: the version shown, every message's versions named. */
  function view(record: ConversationRecord): Conversation {
    const tree = createMessageTree(messages.listByConversation(record.id));
    const path = tree.pathTo(record.activeLeafId);
    const attachedIds = path.flatMap((message) =>
      message.author === 'person' ? message.content.attachments.map((file) => file.fileId) : [],
    );
    const attached = new Map<string, ConversationFile>(
      files.findMany(attachedIds).map((file) => [file.id, toConversationFile(file)]),
    );
    const toMessage = (message: MessageRecord): Message => {
      const base = {
        id: message.id,
        parentId: message.parentId,
        versionIds: tree.versionIdsOf(message),
        createdAt: message.createdAt.toISOString(),
      };
      if (message.author === 'person') {
        return {
          ...base,
          author: 'person',
          text: message.content.text,
          // An attached entity's content shows as the entity.
          files: message.content.attachments.flatMap((file) =>
            file.fromEntity ? [] : (attached.get(file.fileId) ?? []),
          ),
          entities: (message.content.entities ?? []).map(
            ({ type, providerId, ownerId, id, via, title, providerName, file }) => ({
              type,
              providerId,
              ownerId,
              id,
              via,
              title,
              providerName,
              file,
            }),
          ),
        };
      }
      return {
        ...base,
        author: 'assistant',
        model: message.model,
        effort: message.effort,
        status: message.status,
        error: message.error,
        promptTokens: message.content.promptTokens ?? null,
        parts: answerParts(message.content, message.status === 'running'),
      };
    };
    return { ...toConversationSummary(record), messages: path.map(toMessage) };
  }

  /** Deletes a conversation once its answer stopped, with its files. */
  async function remove(record: ConversationRecord): Promise<void> {
    await turns.stop(record.id);
    messages.deleteByConversation(record.id);
    conversations.delete(record.id);
    await files.deleteByConversation(record.id);
  }

  return {
    getRecord,
    view,

    /** The account's conversations, latest first: temporary ones are never listed. */
    list(accountId: string): ConversationSummary[] {
      return conversations
        .listByAccount(accountId)
        .filter((record) => record.temporary === null)
        .map(toConversationSummary);
    },

    get(accountId: string, conversationId: string): Conversation {
      return view(getRecord(accountId, conversationId));
    },

    /** A page still shows this temporary conversation: it stays an hour more. */
    keepAlive(accountId: string, conversationId: string): void {
      const record = getRecord(accountId, conversationId);
      if (record.temporary === null) {
        throw new HTTPException(400, { message: 'This conversation is not temporary.' });
      }
      conversations.update(record.id, { keptAliveAt: new Date() });
    },

    /**
     * Deletes the temporary conversations no page showed for an hour, unless an answer is
     * being written.
     */
    async sweepTemporary(now = Date.now()): Promise<void> {
      const left = conversations.listLeftTemporary(new Date(now - TEMPORARY_CONVERSATION_TTL_MS));
      for (const record of left) {
        if (!turns.isRunning(record.id)) await remove(record);
      }
    },

    /** Renames the conversation, or moves it into one of the account's projects, or out. */
    update(accountId: string, conversationId: string, update: ConversationUpdate) {
      const record = getRecord(accountId, conversationId);
      if (update.projectId && record.temporary !== null) {
        throw new HTTPException(400, { message: 'A temporary conversation is in no project.' });
      }
      if (update.projectId) projects.getOwned(accountId, update.projectId);
      const changes = {
        ...(update.title !== undefined && { title: update.title }),
        ...(update.projectId !== undefined && { projectId: update.projectId }),
      };
      conversations.update(record.id, changes);
      return toConversationSummary({ ...record, ...changes }) satisfies ConversationSummary;
    },

    /** Shows another version of a message, and the conversation from it by its latest answers. */
    selectBranch(accountId: string, conversationId: string, messageId: string): Conversation {
      const record = getRecord(accountId, conversationId);
      if (turns.isRunning(record.id)) throw turnRunning();
      const tree = createMessageTree(messages.listByConversation(record.id));
      const leaf = tree.latestLeafFrom(messageId);
      if (!leaf) throw new HTTPException(404, { message: 'Message not found.' });
      conversations.update(record.id, { activeLeafId: leaf.id });
      return view({ ...record, activeLeafId: leaf.id });
    },

    async delete(accountId: string, conversationId: string): Promise<void> {
      await remove(getRecord(accountId, conversationId));
    },

    /** The account is gone: so are its conversations. */
    async deleteOwnedBy(accountId: string): Promise<void> {
      for (const record of conversations.listByAccount(accountId)) await remove(record);
    },
  };
}

export type ConversationService = ReturnType<typeof createConversationService>;
