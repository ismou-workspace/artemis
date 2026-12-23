import { randomInt } from 'node:crypto';
import type { Logger } from '@ismou-workspace/server-kit';
import type { ModelTasks } from '../chat/model-tasks';
import type { TurnRegistry } from '../chat/turn-registry';
import type { MessageRecord, MessageRepository } from '../conversations/message.repository';
import { createMessageTree } from '../conversations/message-tree';
import { LEGACY_MODEL_REF } from '../models/model-catalog';
import type { ChunkRecord, CompactionRepository } from './compaction.repository';
import { renderMemoryBlock } from './compaction-block';
import { ledgerOf } from './compaction-ledger';
import {
  COMPACTION,
  CONTEXT_WINDOW_TOKENS,
  cutOf,
  estimateTokens,
  fullTurnsOf,
  promptEstimate,
  type Turn,
} from './compaction-policy';
import {
  readSummary,
  readTurns,
  type SummaryHit,
  type SummaryPart,
  searchSummaries,
  searchTurns,
  type TurnHit,
} from './compaction-search';
import { COMPACTOR_PROMPT, compactorInput, parseSummary, type Summary } from './compaction-summary';
import { renderTurns } from './compaction-transcript';

/** How long one summary may take before it is given up. */
const SUMMARY_TIMEOUT_MS = 180_000;
/** Attempts to get a valid summary: the second one is told why the first was refused. */
const SUMMARY_ATTEMPTS = 2;
/** Failed compactions in a row before a conversation's compaction pauses. */
const BREAKER_FAILURES = 3;
const BREAKER_PAUSE_MS = 60 * 60 * 1000;
const SHORT_ID_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const SHORT_ID_LENGTH = 5;

export interface CompactionServiceOptions {
  chunks: CompactionRepository;
  messages: Pick<MessageRepository, 'listByConversation'>;
  summarizer: Pick<ModelTasks, 'summarize'>;
  /** The conversations' running turns: a conversation with one is not compacted. */
  turns: Pick<TurnRegistry, 'isRunning'>;
  logger: Logger;
  /** Called once a conversation is compacted; its failure never fails the compaction. */
  onCompacted?: (conversationId: string) => Promise<void>;
  /** The clock: a test moves it past the breaker's pause. */
  now?: () => number;
}

/**
 * Where a path stands in compaction: the path, the chunks that hold on it, and the first message
 * the model still gets verbatim.
 */
export interface CompactionState {
  conversationId: string;
  path: MessageRecord[];
  /** The chunks holding on this path, oldest first. */
  chunks: ChunkRecord[];
  /** The newest of them: the messages before its cut are not sent. */
  active: ChunkRecord | undefined;
  /** The most recent summaries, shown to the model. */
  visible: ChunkRecord[];
  /** The index in `path` of the first message sent verbatim. */
  keptFrom: number;
}

/** What the answer tools can do on a path: the summaries and the compacted turns of that path. */
export interface CompactionScope {
  hasSummaries: boolean;
  searchSummaries(query: string, limit: number): SummaryHit[];
  readSummary(shortId: string, part: number): SummaryPart | undefined;
  searchTurns(query: string, limit: number): TurnHit[];
  readTurns(ids: readonly string[]): { text: string; missing: string[] };
}

function newShortId(taken: ReadonlySet<string>): string {
  for (;;) {
    let id = '';
    for (let index = 0; index < SHORT_ID_LENGTH; index++) {
      id += SHORT_ID_ALPHABET[randomInt(SHORT_ID_ALPHABET.length)];
    }
    const shortId = `s-${id}`;
    if (!taken.has(shortId)) return shortId;
  }
}

function summaryTokensOf(chunks: readonly ChunkRecord[]): number {
  return chunks.reduce((sum, chunk) => sum + estimateTokens(chunk.small), 0);
}

/** Where a conversation's compaction stands: a job runs, it is paused after failures, or idle. */
export type CompactionStatus = 'idle' | 'compacting' | 'paused';

/**
 * What the next request of a path weighs, as compaction counts it (estimated): the trigger is
 * compared with `tokens`, and the window with the same figure in the model's own tokens.
 */
export interface CompactionBudget {
  tokens: number;
  turnTokens: number;
  summaryTokens: number;
  overheadTokens: number;
  triggerTokens: number;
  windowTokens: number;
  /** The full turns kept verbatim. */
  turns: number;
  /** The full turns the spans of the path cover. */
  compactedTurns: number;
  summariesShown: number;
  /** Whether the kept turns can be compacted now: with a single full turn, nothing can. */
  compactable: boolean;
}

/** The budget of a path: the kept turns, the summaries shown, and the overhead of the prompt. */
export function budgetOf(state: CompactionState): CompactionBudget {
  const turns = fullTurnsOf(state.path.slice(state.keptFrom));
  const turnTokens = turns.reduce((sum, turn) => sum + turn.tokens, 0);
  const summaryTokens = summaryTokensOf(state.visible);
  return {
    tokens: promptEstimate(turns, summaryTokens),
    turnTokens,
    summaryTokens,
    overheadTokens: COMPACTION.promptOverheadTokens,
    triggerTokens: COMPACTION.triggerTokens,
    windowTokens: CONTEXT_WINDOW_TOKENS,
    turns: turns.length,
    compactedTurns: fullTurnsOf(state.path.slice(0, state.keptFrom)).length,
    summariesShown: state.visible.length,
    compactable: cutOf(turns) !== undefined,
  };
}

/**
 * Conversation compaction: the chunks of each path, the asynchronous job that writes a chunk when
 * a full turn ends above the trigger, and the scope of the answer tools. A chunk is written once and
 * never changed; messages leave a path's context only when their chunk exists.
 */
export function createCompactionService({
  chunks,
  messages,
  summarizer,
  turns,
  logger,
  onCompacted,
  now = Date.now,
}: CompactionServiceOptions) {
  /** The compaction running per conversation: one at a time. */
  const running = new Map<string, Promise<void>>();
  /** Failed compactions in a row, and when a paused conversation may be compacted again. */
  const failures = new Map<string, number>();
  const pausedUntil = new Map<string, number>();

  function stateOf(conversationId: string, leafId: string | null): CompactionState {
    // A conversation with no message yet has no path.
    const path = leafId
      ? createMessageTree(messages.listByConversation(conversationId)).pathTo(leafId)
      : [];
    const positions = new Map(path.map((message, index) => [message.id, index]));
    const held = chunks
      .listByConversation(conversationId)
      .filter((chunk) => positions.has(chunk.endMessageId))
      .sort((a, b) => (positions.get(a.endMessageId) ?? 0) - (positions.get(b.endMessageId) ?? 0));
    const active = held.at(-1);
    const keptFrom = active ? (positions.get(active.endMessageId) ?? -1) + 1 : 0;
    return {
      conversationId,
      path,
      chunks: held,
      active,
      visible: held.slice(-COMPACTION.visibleChunks),
      keptFrom,
    };
  }

  /** Writes a chunk for the turns before the cut; never throws out of the job. */
  async function compact(
    state: CompactionState,
    cut: readonly Turn[],
    firstTurn: number,
    model: string | null,
  ): Promise<void> {
    const last = cut.at(-1);
    if (!last) return;
    const transcript = renderTurns(cut, firstTurn);
    let user = compactorInput(state.active?.small, transcript);
    let inputTokens = 0;
    let outputTokens = 0;
    let summary: Summary | undefined;
    let reason = '';
    for (let attempt = 0; attempt < SUMMARY_ATTEMPTS && !summary; attempt++) {
      const reply = await summarizer.summarize(model, {
        system: COMPACTOR_PROMPT,
        user,
        signal: AbortSignal.timeout(SUMMARY_TIMEOUT_MS),
      });
      inputTokens += reply.inputTokens;
      outputTokens += reply.outputTokens;
      const parsed = parseSummary(reply.text);
      if (parsed.ok) summary = parsed.summary;
      else {
        reason = parsed.error;
        user = `${user}\n\nYour previous answer was refused: ${reason} Answer again with only the JSON object.`;
      }
    }
    if (!summary) throw new Error(`The summary was not written: ${reason}`);
    const taken = new Set(chunks.listByConversation(state.conversationId).map((c) => c.shortId));
    const chunk = chunks.create({
      conversationId: state.conversationId,
      shortId: newShortId(taken),
      parentId: state.active?.id ?? null,
      endMessageId: last.answer.id,
      firstTurn,
      lastTurn: firstTurn + cut.length - 1,
      small: summary.small,
      detailed: summary.detailed,
      keywords: summary.keywords,
      ledger: ledgerOf(cut, firstTurn),
      model: model ?? LEGACY_MODEL_REF,
      inputTokens,
      outputTokens,
    });
    failures.delete(state.conversationId);
    logger.info(
      { conversationId: state.conversationId, chunk: chunk.shortId, turns: cut.length },
      'A conversation was compacted.',
    );
    await onCompacted?.(state.conversationId).catch((error: unknown) => {
      logger.warn({ err: error }, 'What follows a compaction failed.');
    });
  }

  function recordFailure(conversationId: string, error: unknown): void {
    const count = (failures.get(conversationId) ?? 0) + 1;
    if (count >= BREAKER_FAILURES) {
      failures.delete(conversationId);
      pausedUntil.set(conversationId, now() + BREAKER_PAUSE_MS);
    } else {
      failures.set(conversationId, count);
    }
    logger.warn({ err: error, conversationId }, 'A conversation was not compacted.');
  }

  function statusOf(conversationId: string): CompactionStatus {
    if (running.has(conversationId)) return 'compacting';
    if ((pausedUntil.get(conversationId) ?? 0) > now()) return 'paused';
    return 'idle';
  }

  return {
    /**
     * The state of the path that ends at `leafId`: what it keeps, and what the model is shown of
     * the compacted part.
     */
    stateOf,

    /**
     * What developer mode shows of a version: its status, its budget, and the chunks holding on its
     * path (oldest first).
     */
    overviewOf(conversationId: string, leafId: string | null) {
      const state = stateOf(conversationId, leafId);
      return {
        status: statusOf(conversationId),
        budget: budgetOf(state),
        chunks: state.chunks,
      };
    },

    /**
     * Schedules a chunk when a full turn ended and the prompt of the path reaches the trigger. It
     * never waits: the job runs in the background, and the messages it covers leave the context
     * only once their chunk exists. Nothing is scheduled with a single full turn to compact, nor
     * while the conversation has a turn running: the turn's own requests keep their context.
     */
    schedule({
      conversationId,
      leafId,
      model,
    }: {
      conversationId: string;
      leafId: string;
      /** The conversation's model: it writes the summaries. */
      model: string | null;
    }): void {
      if (running.has(conversationId) || turns.isRunning(conversationId)) return;
      if ((pausedUntil.get(conversationId) ?? 0) > now()) return;
      const state = stateOf(conversationId, leafId);
      const kept = fullTurnsOf(state.path.slice(state.keptFrom));
      if (promptEstimate(kept, summaryTokensOf(state.visible)) < COMPACTION.triggerTokens) return;
      const cut = cutOf(kept);
      if (!cut) return;
      const firstTurn = fullTurnsOf(state.path.slice(0, state.keptFrom)).length + 1;
      const job = compact(state, cut, firstTurn, model)
        .catch((error: unknown) => recordFailure(conversationId, error))
        .finally(() => running.delete(conversationId));
      running.set(conversationId, job);
    },

    /** The scope of the answer tools on a path: its summaries, and the turns it compacted. */
    scopeOf(state: CompactionState): CompactionScope {
      const compacted = fullTurnsOf(state.path.slice(0, state.keptFrom));
      const firstTurn = 1;
      return {
        hasSummaries: state.chunks.length > 0,
        searchSummaries: (query, limit) => searchSummaries(state.chunks, query, limit),
        readSummary: (shortId, part) => readSummary(state.chunks, shortId, part),
        searchTurns: (query, limit) => searchTurns(compacted, firstTurn, query, limit),
        readTurns: (ids) => readTurns(compacted, firstTurn, ids),
      };
    },

    /** The memory block for the first message sent verbatim: the visible summaries. */
    memoryBlockOf(state: CompactionState): string {
      return renderMemoryBlock(
        state.visible.map((chunk) => ({
          shortId: chunk.shortId,
          firstTurn: chunk.firstTurn,
          lastTurn: chunk.lastTurn,
          small: chunk.small,
        })),
      );
    },

    /** Removes a conversation's chunks, with the conversation. */
    deleteByConversation(conversationId: string): void {
      chunks.deleteByConversation(conversationId);
    },

    /** Resolves when no compaction runs (tests wait for it). */
    async idle(): Promise<void> {
      while (running.size > 0) await Promise.all([...running.values()]);
    },
  };
}

export type CompactionService = ReturnType<typeof createCompactionService>;
