import type {
  ArtemisUIMessage,
  Conversation,
  ConversationFile,
  ConversationSummary,
  ConversationUpdate,
} from '@ismou-workspace/artemis-contracts';
import { HTTPException } from 'hono/http-exception';
import type { TurnRegistry } from '../chat/turn-registry';
import type { CompactionService } from '../compaction/compaction.service';
import {
  type ConversationFileService,
  toConversationFile,
} from '../files/conversation-file.service';
import {
  type ConversationListing,
  type ConversationRecord,
  type ConversationRepository,
  toConversationListing,
} from './conversation.repository';
import type { MessageRecord, MessageRepository } from './message.repository';
import { createMessageTree } from './message-tree';
import { answerUIMessage, personUIMessage } from './ui-messages';

export const conversationNotFound = () =>
  new HTTPException(404, { message: 'Conversation not found.' });

export const turnRunning = () =>
  new HTTPException(409, { message: 'An answer is being written: wait for it, or stop it.' });

export interface ConversationServiceOptions {
  conversations: ConversationRepository;
  messages: MessageRepository;
  files: Pick<ConversationFileService, 'findMany' | 'deleteByConversation'>;
  turns: Pick<TurnRegistry, 'isRunning' | 'stop'>;
  compaction: Pick<CompactionService, 'deleteByConversation'>;
}

/**
 * The conversations of each account, read and arranged by their owner only: listed, shown, renamed
 * and deleted with their files, the version shown of any of them shown in another one.
 */
export function createConversationService({
  conversations,
  messages,
  files,
  turns,
  compaction,
}: ConversationServiceOptions) {
  const summaryOf = (listing: ConversationListing): ConversationSummary => ({
    ...listing,
    running: turns.isRunning(listing.id),
  });

  function getRecord(accountId: string, conversationId: string): ConversationRecord {
    const record = conversations.find(conversationId);
    if (!record || record.accountId !== accountId) throw conversationNotFound();
    return record;
  }

  /**
   * The conversation as its owner sees it: the version shown, as UI messages, every message's
   * versions named. Shown, it is read.
   */
  function view(record: ConversationRecord): Conversation {
    const tree = createMessageTree(messages.listByConversation(record.id));
    const path = tree.pathTo(record.activeLeafId);
    const attachedIds = path.flatMap((message) =>
      message.author === 'person' ? message.content.attachments.map((file) => file.fileId) : [],
    );
    const attached = new Map<string, ConversationFile>(
      files.findMany(attachedIds).map((file) => [file.id, toConversationFile(file)]),
    );
    const toMessage = (message: MessageRecord): ArtemisUIMessage => {
      const placement = { versionIds: tree.versionIdsOf(message) };
      if (message.author === 'assistant') return answerUIMessage(message, placement);
      return personUIMessage(
        message,
        // An attached entity's content shows as the entity.
        message.content.attachments.flatMap((file) =>
          file.fromEntity ? [] : (attached.get(file.fileId) ?? []),
        ),
        (message.content.entities ?? []).map(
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
        placement,
      );
    };
    if (record.unread) conversations.update(record.id, { unread: false });
    return {
      ...summaryOf(toConversationListing({ ...record, unread: false })),
      messages: path.map(toMessage),
    };
  }

  /** Deletes a conversation once its answer stopped, with its messages and files. */
  async function remove(record: ConversationRecord): Promise<void> {
    await turns.stop(record.id);
    messages.deleteByConversation(record.id);
    compaction.deleteByConversation(record.id);
    conversations.delete(record.id);
    await files.deleteByConversation(record.id);
  }

  return {
    getRecord,
    view,

    /** The account's conversations, the main one included, latest first. */
    list(accountId: string): ConversationSummary[] {
      return conversations.list(accountId).map(summaryOf);
    },

    /** One of the account's conversations. */
    get(accountId: string, conversationId: string): Conversation {
      return view(getRecord(accountId, conversationId));
    },

    /** Renames a conversation. */
    update(accountId: string, conversationId: string, update: ConversationUpdate) {
      const record = getRecord(accountId, conversationId);
      conversations.update(record.id, { title: update.title });
      return summaryOf(toConversationListing({ ...record, title: update.title }));
    },

    /** Shows another version of a message, and the conversation from it by its latest answers. */
    selectBranch(accountId: string, conversationId: string, messageId: string): Conversation {
      const record = getRecord(accountId, conversationId);
      if (turns.isRunning(record.id)) throw turnRunning();
      const tree = createMessageTree(messages.listByConversation(record.id));
      const leaf = tree.leafFrom(messageId);
      if (!leaf) throw new HTTPException(404, { message: 'Message not found.' });
      conversations.update(record.id, { activeLeafId: leaf.id });
      messages.markVisited(tree.pathTo(leaf.id).map((message) => message.id));
      return view({ ...record, activeLeafId: leaf.id });
    },

    /** Deletes a conversation with its files. */
    async delete(accountId: string, conversationId: string): Promise<void> {
      await remove(getRecord(accountId, conversationId));
    },

    /** The account is gone, or it clears its conversations: so are all of them, with their files. */
    async deleteOwnedBy(accountId: string): Promise<void> {
      for (const record of conversations.listByAccount(accountId)) await remove(record);
    },
  };
}

export type ConversationService = ReturnType<typeof createConversationService>;
