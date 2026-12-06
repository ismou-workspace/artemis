import { MEMORY_PAGE_SIZE, type MemoryPage } from '@ismou-workspace/artemis-contracts';
import type { Logger } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import type { TurnRegistry } from '../chat/turn-registry';
import type { ConversationRepository } from '../conversations/conversation.repository';
import type { MessageRepository } from '../conversations/message.repository';
import { createMessageTree } from '../conversations/message-tree';
import { transcriptOf } from '../conversations/transcript';
import type { PreferencesService } from '../preferences/preferences.service';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import type { HindsightClient, HindsightServer } from './hindsight.client';

/** How long a conversation stays quiet before memory learns from it. */
export const MEMORIZE_AFTER_IDLE_MS = 10 * 60 * 1000;

/** The memory bank of an account: one each, never shared. */
export function memoryBankOf(accountId: string): string {
  return `artemis-${accountId}`;
}

/** The document memory keeps of a conversation, replaced as the conversation goes on. */
export function memoryDocumentOf(conversationId: string): string {
  return `conversation:${conversationId}`;
}

export interface MemoryServiceOptions {
  hindsight: HindsightClient;
  settings: Pick<ServiceSettingsService, 'find' | 'get'>;
  preferences: Pick<PreferencesService, 'get'>;
  conversations: ConversationRepository;
  messages: Pick<MessageRepository, 'listByConversation'>;
  turns: Pick<TurnRegistry, 'isRunning'>;
  logger: Logger;
}

/**
 * What Artemis remembers of each account, on the Hindsight server administrators set: it
 * recalls what bears on each message, and learns from each conversation once it went quiet.
 * People see what it remembers, and make it forget.
 */
export function createMemoryService({
  hindsight,
  settings,
  preferences,
  conversations,
  messages,
  turns,
  logger,
}: MemoryServiceOptions) {
  /** The Hindsight server, when administrators set one. */
  function server(): HindsightServer | undefined {
    const found = settings.find('hindsight');
    return found?.url ? { url: found.url, key: found.key } : undefined;
  }

  /** The server, or a 503 saying it isn't set. */
  function requireServer(): HindsightServer {
    const { url, key } = settings.get('hindsight');
    if (!url) throw new HTTPException(503, { message: 'Artemis has no Hindsight yet.' });
    return { url, key };
  }

  /** A failure of Hindsight, as people are told it. */
  function unreachable(error: unknown, action: string): HTTPException {
    logger.warn({ err: error }, `Hindsight failed to ${action}.`);
    return new HTTPException(502, {
      message: 'The memory server did not answer: try again later.',
    });
  }

  return {
    /** Whether Artemis remembers for the account now: memory set up, and wanted. */
    enabledFor(accountId: string): boolean {
      return server() !== undefined && preferences.get(accountId).memory;
    },

    /** What memory holds that bears on `query`; nothing when off, or when it fails. */
    async recall(accountId: string, query: string): Promise<string[]> {
      const reached = server();
      if (!reached || !query.trim() || !preferences.get(accountId).memory) return [];
      try {
        return await hindsight.recall(reached, memoryBankOf(accountId), query);
      } catch (error) {
        logger.warn({ err: error }, 'Hindsight failed to recall: the answer goes on without it.');
        return [];
      }
    },

    async list(accountId: string, query: { q?: string; offset: number }): Promise<MemoryPage> {
      const reached = requireServer();
      try {
        return await hindsight.list(reached, memoryBankOf(accountId), {
          q: query.q || undefined,
          offset: query.offset,
          limit: MEMORY_PAGE_SIZE,
        });
      } catch (error) {
        throw unreachable(error, 'list memories');
      }
    },

    async forget(accountId: string, memoryId: string): Promise<void> {
      const reached = requireServer();
      let found: boolean;
      try {
        found = await hindsight.invalidate(reached, memoryBankOf(accountId), memoryId);
      } catch (error) {
        throw unreachable(error, 'forget a memory');
      }
      if (!found) throw new HTTPException(404, { message: 'Memory not found.' });
    },

    /** Forgets everything about the account. */
    async forgetAll(accountId: string): Promise<void> {
      const reached = requireServer();
      try {
        await hindsight.deleteBank(reached, memoryBankOf(accountId));
      } catch (error) {
        throw unreachable(error, 'forget an account');
      }
    },

    /** The account is gone: so is its memory, as far as Hindsight answers. */
    async forgetDeletedAccount(accountId: string): Promise<void> {
      const reached = server();
      if (!reached) return;
      await hindsight.deleteBank(reached, memoryBankOf(accountId)).catch((error: unknown) => {
        logger.warn({ err: error, accountId }, 'Hindsight failed to forget a deleted account.');
      });
    },

    /** Forgets what memory learned from a conversation, deleted. */
    async forgetConversation(accountId: string, conversationId: string): Promise<void> {
      const reached = server();
      if (!reached) return;
      await hindsight
        .deleteDocument(reached, memoryBankOf(accountId), memoryDocumentOf(conversationId))
        .catch((error: unknown) => {
          logger.warn({ err: error, conversationId }, 'Hindsight failed to forget a conversation.');
        });
    },

    /**
     * Hands memory every conversation that went quiet since it last learned from it: the
     * version shown, whole, in place of what it kept before. The conversations of accounts
     * without memory are passed by: turning memory on never reaches back to them.
     */
    async memorizeIdle(now = Date.now()): Promise<void> {
      const reached = server();
      for (const conversation of conversations.listToMemorize(
        new Date(now - MEMORIZE_AFTER_IDLE_MS),
      )) {
        if (turns.isRunning(conversation.id)) continue;
        const leafId = conversation.activeLeafId;
        if (reached && preferences.get(conversation.accountId).memory) {
          const path = createMessageTree(messages.listByConversation(conversation.id)).pathTo(
            leafId,
          );
          const transcript = transcriptOf(path);
          try {
            if (transcript) {
              await hindsight.retain(reached, memoryBankOf(conversation.accountId), {
                documentId: memoryDocumentOf(conversation.id),
                content: transcript,
                timestamp: conversation.updatedAt,
              });
            }
          } catch (error) {
            // Tried again at the next sweep.
            logger.warn(
              { err: error, conversationId: conversation.id },
              'Hindsight failed to retain.',
            );
            continue;
          }
        }
        conversations.update(conversation.id, { memorizedLeafId: leafId });
      }
    },
  };
}

export type MemoryService = ReturnType<typeof createMemoryService>;
