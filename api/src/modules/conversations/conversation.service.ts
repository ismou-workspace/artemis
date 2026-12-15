import type {
  ArtemisUIMessage,
  Conversation,
  ConversationFile,
  ConversationSummary,
  ConversationUpdate,
} from '@ismou-workspace/artemis-contracts';
import { HTTPException } from 'hono/http-exception';
import type { TurnRegistry } from '../chat/turn-registry';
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

import type { CompactionService } from '../compaction/compaction.service';

/** An agent's conversation is changed through its agent only. */
const agentConversation = () =>
  new HTTPException(400, {
    message: 'This conversation belongs to an agent: change the agent instead.',
  });

export interface ConversationServiceOptions {
  conversations: ConversationRepository;
  messages: MessageRepository;
  files: Pick<ConversationFileService, 'findMany' | 'deleteByConversation'>;
  turns: Pick<TurnRegistry, 'isRunning' | 'stop'>;
  compaction: Pick<CompactionService, 'deleteByConversation'>;
}

/**
 * The conversations of each account, read and arranged by their owner only: the Artemis
 * conversations renamed and deleted with their files, the version shown of any of them shown,
 * renamed or deleted as the account's own. An agent's conversation is its agent's (`agents`).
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

    /** The account's Artemis conversations, latest first: the search history. */
    list(accountId: string): ConversationSummary[] {
      return conversations.listArtemis(accountId).map(summaryOf);
    },

    /** Any of the account's conversations, an agent's included. */
    get(accountId: string, conversationId: string): Conversation {
      return view(getRecord(accountId, conversationId));
    },

    /** Renames an Artemis conversation. */
    update(accountId: string, conversationId: string, update: ConversationUpdate) {
      const record = getRecord(accountId, conversationId);
      if (record.agentId !== null) throw agentConversation();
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

    /** Deletes an Artemis conversation with its files. */
    async delete(accountId: string, conversationId: string): Promise<void> {
      const record = getRecord(accountId, conversationId);
      if (record.agentId !== null) throw agentConversation();
      await remove(record);
    },

    /** Deletes the conversation of an agent being deleted, if it was started. */
    async deleteAgentConversation(conversationId: string): Promise<void> {
      const record = conversations.find(conversationId);
      if (record) await remove(record);
    },

    /** The account is gone: so are its conversations, agents' included. */
    async deleteOwnedBy(accountId: string): Promise<void> {
      for (const record of conversations.listByAccount(accountId)) await remove(record);
    },
  };
}

export type ConversationService = ReturnType<typeof createConversationService>;
