import { createHash, randomUUID } from 'node:crypto';
import { MEMORY_PAGE_SIZE, type MemoryPage } from '@ismou-workspace/artemis-contracts';
import type { Logger } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import type { TurnRegistry } from '../chat/turn-registry';
import type {
  ConversationRecord,
  ConversationRepository,
} from '../conversations/conversation.repository';
import type { MessageRepository } from '../conversations/message.repository';
import { createMessageTree } from '../conversations/message-tree';
import { transcriptOf } from '../conversations/transcript';
import type { PreferencesService } from '../preferences/preferences.service';
import type { ProjectRepository } from '../projects/project.repository';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import type { ActiveConversationRepository } from './active-conversation.repository';
import type { HindsightClient, HindsightServer } from './hindsight.client';
import { bankTemplate, CONVERSATION_STRATEGY } from './memory-bank';

/** How long the conversation an account holds stays quiet before memory learns from it. */
export const MEMORIZE_AFTER_IDLE_MS = 60 * 60 * 1000;

/** The hour (server time) memory consolidates every bank, once a night. */
export const CONSOLIDATION_HOUR = 5;

const BANK_PREFIX = 'artemis-';

/** The memory bank of an account: one each, never shared. */
export function memoryBankOf(accountId: string): string {
  return `${BANK_PREFIX}${accountId}`;
}

/** The document memory keeps of a conversation, added to as the conversation goes on. */
export function memoryDocumentOf(conversationId: string): string {
  return `conversation:${conversationId}`;
}

/** A UUID derived from `seed`: the same messages sent twice are one operation for Hindsight. */
function operationIdOf(seed: string): string {
  const hex = createHash('sha256').update(seed).digest('hex');
  const variant = ((Number.parseInt(hex.charAt(16), 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** What memory is told about a conversation it learns from. */
function contextOf(conversation: ConversationRecord, projectName: string | undefined): string {
  const named = conversation.title ? `, in the conversation “${conversation.title}”` : '';
  const project = projectName ? `, in their project “${projectName}”` : '';
  return `A private conversation between a person and Artemis, their assistant${named}${project}.`;
}

/** The hour and the day it is in `timeZone`. */
function clockOf(now: Date, timeZone: string): { hour: number; day: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((found) => found.type === type)?.value ?? '';
  return {
    hour: Number(part('hour')),
    day: `${part('year')}-${part('month')}-${part('day')}`,
  };
}

export interface MemoryServiceOptions {
  hindsight: HindsightClient;
  settings: Pick<ServiceSettingsService, 'find' | 'get'>;
  preferences: Pick<PreferencesService, 'get'>;
  conversations: ConversationRepository;
  messages: Pick<MessageRepository, 'listByConversation'>;
  active: ActiveConversationRepository;
  projects: Pick<ProjectRepository, 'find'>;
  turns: Pick<TurnRegistry, 'isRunning'>;
  logger: Logger;
  /** The time zone of the nightly consolidation and of the times memories give: the server's. */
  timeZone?: string;
}

/**
 * What Artemis remembers of each account, on the Hindsight server administrators set. It recalls
 * what bears on each message. It learns from the conversation an account holds once the account
 * moves to another one, after an hour without a message, or when Claude is asked to remember now:
 * what was added since, or the whole version shown when people moved to another one. Every night
 * at 5:00 it consolidates what it learned. People see what it remembers, and make it forget.
 */
export function createMemoryService({
  hindsight,
  settings,
  preferences,
  conversations,
  messages,
  active,
  projects,
  turns,
  logger,
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone,
}: MemoryServiceOptions) {
  /** Banks set up by this process, by server and bank. A failed setup is tried again. */
  const templates = new Map<string, Promise<void>>();
  /** The conversations being memorized: one at a time each, in order. */
  const memorizing = new Map<string, Promise<void>>();
  let consolidatedOn: string | undefined;
  let consolidating = false;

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

  /** Sets the bank up with Artemis's template, once per process. */
  function ensureTemplate(reached: HindsightServer, bankId: string): Promise<void> {
    const key = `${reached.url}\n${bankId}`;
    let setup = templates.get(key);
    if (!setup) {
      setup = hindsight.importTemplate(reached, bankId, bankTemplate(timeZone));
      templates.set(key, setup);
      setup.catch(() => {
        if (templates.get(key) === setup) templates.delete(key);
      });
    }
    return setup;
  }

  /** Forgets that the account's bank was set up: it was deleted. */
  function forgetTemplate(reached: HindsightServer, accountId: string) {
    templates.delete(`${reached.url}\n${memoryBankOf(accountId)}`);
  }

  /**
   * Hands memory what it hasn't kept of the conversation's version shown: what follows the
   * message it kept last, or the whole version when people moved to another one. An answer still
   * being written waits for its end. The conversations of accounts without memory are passed by:
   * turning memory on never reaches back to them.
   */
  async function memorizeNow(conversationId: string): Promise<void> {
    const conversation = conversations.find(conversationId);
    if (!conversation?.activeLeafId) return;
    const path = createMessageTree(messages.listByConversation(conversationId)).pathTo(
      conversation.activeLeafId,
    );
    const last = path.at(-1);
    if (last?.author === 'assistant' && last.status === 'running') path.pop();
    const leaf = path.at(-1);
    if (!leaf || leaf.id === conversation.memorizedLeafId) return;

    const reached = server();
    if (reached && preferences.get(conversation.accountId).memory) {
      const kept = path.findIndex((message) => message.id === conversation.memorizedLeafId);
      const replace = conversation.memorizedLeafId !== null && kept < 0;
      const sent = replace ? path : path.slice(kept + 1);
      const transcript = transcriptOf(sent);
      if (transcript.length > 0) {
        const bankId = memoryBankOf(conversation.accountId);
        await ensureTemplate(reached, bankId);
        await hindsight.retain(reached, bankId, {
          documentId: memoryDocumentOf(conversationId),
          content: JSON.stringify(transcript),
          timestamp: conversation.createdAt,
          context: contextOf(
            conversation,
            conversation.projectId ? projects.find(conversation.projectId)?.name : undefined,
          ),
          strategy: CONVERSATION_STRATEGY,
          updateMode: replace ? 'replace' : 'append',
          // Going back to a version kept before replaces it again: a new operation each time.
          operationId: replace
            ? randomUUID()
            : operationIdOf(`${conversationId}:${sent.map((message) => message.id).join(',')}`),
        });
      }
    }
    conversations.update(conversationId, { memorizedLeafId: leaf.id });
  }

  /** Memorizes the conversation after what is memorizing it already. Never rejects. */
  function memorize(conversationId: string): Promise<void> {
    const next = (memorizing.get(conversationId) ?? Promise.resolve())
      .then(() => memorizeNow(conversationId))
      .catch((error: unknown) => {
        // Tried again at the next sweep.
        logger.warn({ err: error, conversationId }, 'Hindsight failed to retain.');
      });
    memorizing.set(conversationId, next);
    void next.then(() => {
      if (memorizing.get(conversationId) === next) memorizing.delete(conversationId);
    });
    return next;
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

    /** Claude's own search of the account's memory, more thorough than the recall. */
    search(accountId: string, query: string): Promise<string[]> {
      return hindsight.recall(requireServer(), memoryBankOf(accountId), query, 'mid');
    },

    /** Claude's question to the account's memory, answered from its memories and summaries. */
    ask(accountId: string, question: string): Promise<string> {
      return hindsight.reflect(requireServer(), memoryBankOf(accountId), question);
    },

    /**
     * The account writes in `conversationId`: it becomes the one the account holds, and memory
     * learns from the one it held before.
     */
    activate(accountId: string, conversationId: string, now = new Date()): void {
      const before = active.activate(accountId, conversationId, now);
      if (before && before.conversationId !== conversationId) void memorize(before.conversationId);
    },

    /**
     * An answer ended: memory learns from its conversation when Claude was asked to remember it
     * now, or when the account moved to another one meanwhile.
     */
    answered(conversation: ConversationRecord, remember: boolean): Promise<void> {
      if (remember || active.find(conversation.accountId)?.conversationId !== conversation.id) {
        return memorize(conversation.id);
      }
      return Promise.resolve();
    },

    /**
     * Memory learns from the conversations people left: those held without a message for an
     * hour, and those it couldn't keep earlier (Hindsight failed, or people moved to another
     * version of a conversation they no longer hold).
     */
    async memorizeIdle(now = Date.now()): Promise<void> {
      const quiet = active.listIdle(new Date(now - MEMORIZE_AFTER_IDLE_MS));
      await Promise.all(
        quiet.flatMap((held) => (active.end(held) ? [memorize(held.conversationId)] : [])),
      );
      for (const conversation of conversations.listToMemorize()) {
        if (turns.isRunning(conversation.id)) continue;
        if (active.find(conversation.accountId)?.conversationId === conversation.id) continue;
        await memorize(conversation.id);
      }
    },

    /**
     * At 5:00, once a night, every bank turns what it learned into lasting observations, and its
     * mental models are refreshed (Hindsight's own consolidation after each retain is off).
     */
    async consolidateNightly(now = new Date()): Promise<void> {
      const { hour, day } = clockOf(now, timeZone);
      if (hour !== CONSOLIDATION_HOUR || day === consolidatedOn || consolidating) return;
      const reached = server();
      if (!reached) return;
      // Marked first: a failure isn't tried again every minute of the hour.
      consolidatedOn = day;
      consolidating = true;
      try {
        const banks = (await hindsight.listBanks(reached)).filter((bankId) =>
          bankId.startsWith(BANK_PREFIX),
        );
        for (const bankId of banks) {
          try {
            await ensureTemplate(reached, bankId);
            await hindsight.consolidate(reached, bankId);
          } catch (error) {
            logger.warn({ err: error, bankId }, 'Hindsight failed to consolidate a bank.');
          }
        }
      } finally {
        consolidating = false;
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

    /**
     * Forgets everything about the account: its bank goes, documents included, so what memory
     * kept of a conversation is never learned again. Later messages are.
     */
    async forgetAll(accountId: string): Promise<void> {
      const reached = requireServer();
      forgetTemplate(reached, accountId);
      try {
        await hindsight.deleteBank(reached, memoryBankOf(accountId));
      } catch (error) {
        throw unreachable(error, 'forget an account');
      }
    },

    /** The account is gone: so is its memory, as far as Hindsight answers. */
    async forgetDeletedAccount(accountId: string): Promise<void> {
      active.delete(accountId);
      const reached = server();
      if (!reached) return;
      forgetTemplate(reached, accountId);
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
  };
}

export type MemoryService = ReturnType<typeof createMemoryService>;
