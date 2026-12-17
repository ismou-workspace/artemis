import type { QueryClient } from '@tanstack/react-query';
import { readUIMessageStream, type UIMessageChunk } from 'ai';
import type { ArtemisUIMessage, ArtemisUIMessageChunk, TurnInput } from '../index.ts';
import { followTurn, startTurn, steerTurn } from './conversations.api.ts';
import { refreshConversation } from './use-conversations.ts';

/**
 * How long an answer's stream stays open once no page shows its conversation: the page a new
 * conversation moves to takes it up meanwhile.
 */
export const RELEASE_GRACE_MS = 2000;

/** How long a stream cut short waits before it may be followed again. */
export const FOLLOW_AGAIN_DELAY_MS = 2000;

/** An answer followed as it is written. */
export interface TurnStream {
  /** What was written of it so far: none before its stream told its start. */
  answer?: ArtemisUIMessage;
  /** Sent from this page: an answer is being written, even before its stream told it. */
  sent: boolean;
}

interface Entry {
  state: TurnStream;
  abort: AbortController;
  release?: ReturnType<typeof setTimeout>;
}

export interface TurnStreamsOptions {
  /**
   * Tells the pages of what was written at most once per animation frame, not at each chunk: a
   * page then renders once per frame however fast the text comes. Pages open on the answer
   * (`get`) always read the latest state. Off by default (tests read every state).
   */
  coalesce?: boolean;
}

const delay = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

/**
 * The answers this page follows, one per conversation, each folded from its UI message stream
 * (`readUIMessageStream`) into the answer as written so far. A stream comes from a message sent
 * (`send`), or from following the answer being written (`follow`: a page opened on it, or a
 * stream cut short); it stays open while a page shows its conversation (`keep`). Once it ends,
 * the conversation is read again (the server is the truth), then the stream is let go.
 */
export function createTurnStreams(
  queryClient: QueryClient,
  { coalesce = false }: TurnStreamsOptions = {},
) {
  const entries = new Map<string, Entry>();
  const keepers = new Map<string, number>();
  const listeners = new Map<string, Set<() => void>>();

  const notify = (conversationId: string) => {
    for (const listener of listeners.get(conversationId) ?? []) listener();
  };
  // The conversations whose pages are to be told at the next frame (`coalesce`).
  const scheduled = new Map<string, number>();
  const frameOf = (callback: () => void) =>
    typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame(callback)
      : (setTimeout(callback, 16) as unknown as number);
  const cancelFrame = (handle: number) =>
    typeof cancelAnimationFrame === 'function'
      ? cancelAnimationFrame(handle)
      : clearTimeout(handle);
  /** Tells the pages now (what ends or starts an answer), or at the next frame (what is written). */
  const announce = (conversationId: string, now: boolean) => {
    if (!coalesce || now) {
      const handle = scheduled.get(conversationId);
      if (handle !== undefined) cancelFrame(handle);
      scheduled.delete(conversationId);
      notify(conversationId);
      return;
    }
    if (scheduled.has(conversationId)) return;
    scheduled.set(
      conversationId,
      frameOf(() => {
        scheduled.delete(conversationId);
        notify(conversationId);
      }),
    );
  };
  const refresh = (conversationId: string) =>
    refreshConversation(queryClient, conversationId).catch(() => undefined);

  const update = (conversationId: string, entry: Entry, state: TurnStream, now = false) => {
    if (entries.get(conversationId) !== entry) return;
    // The first state of an answer shows at once; the next ones, once per frame.
    const first = entry.state.answer === undefined;
    entry.state = state;
    announce(conversationId, now || first || state.answer === undefined);
  };

  const remove = (conversationId: string, entry: Entry) => {
    if (entries.get(conversationId) !== entry) return;
    clearTimeout(entry.release);
    entries.delete(conversationId);
    announce(conversationId, true);
  };

  /** Lets the stream go once no page has kept its conversation for a moment. */
  const releaseUnkept = (conversationId: string) => {
    const entry = entries.get(conversationId);
    if (!entry || keepers.has(conversationId) || entry.release) return;
    entry.release = setTimeout(() => {
      entry.release = undefined;
      if (keepers.has(conversationId)) return;
      entry.abort.abort();
      remove(conversationId, entry);
    }, RELEASE_GRACE_MS);
  };

  /** Folds the stream into the entry's answer, until it ends. */
  async function read(
    conversationId: string,
    entry: Entry,
    stream: () => Promise<ReadableStream<ArtemisUIMessageChunk> | undefined>,
  ) {
    let finished = false;
    try {
      const chunks = await stream();
      // No answer is being written any more: it ended in between.
      if (!chunks) finished = true;
      else {
        const observed = chunks.pipeThrough(
          new TransformStream<ArtemisUIMessageChunk, UIMessageChunk>({
            transform(chunk, controller) {
              // The conversation got its title: the list (and the page) show it.
              if (chunk.type === 'data-title') void refresh(conversationId);
              if (chunk.type === 'finish') finished = true;
              controller.enqueue(chunk as UIMessageChunk);
            },
          }),
        );
        for await (const answer of readUIMessageStream<ArtemisUIMessage>({ stream: observed })) {
          update(conversationId, entry, { answer, sent: entry.state.sent });
        }
      }
    } catch {
      // Cut short (the network, the page let it go): below.
    }
    if (entry.abort.signal.aborted) return;
    await refresh(conversationId);
    if (!finished) {
      // Cut short: the conversation as the server has it shows, until it may be followed again.
      update(conversationId, entry, { sent: false });
      await delay(FOLLOW_AGAIN_DELAY_MS);
    }
    remove(conversationId, entry);
  }

  function open(conversationId: string, entry: Entry) {
    entries.get(conversationId)?.abort.abort();
    entries.set(conversationId, entry);
    announce(conversationId, true);
    releaseUnkept(conversationId);
  }

  return {
    /** The answer followed in the conversation, if one is. */
    get(conversationId: string): TurnStream | undefined {
      return entries.get(conversationId)?.state;
    },

    subscribe(conversationId: string, listener: () => void) {
      const set = listeners.get(conversationId) ?? new Set();
      listeners.set(conversationId, set);
      set.add(listener);
      return () => {
        set.delete(listener);
        if (set.size === 0) listeners.delete(conversationId);
      };
    },

    /** A page shows the conversation: its answer's stream stays open until it lets it go. */
    keep(conversationId: string) {
      keepers.set(conversationId, (keepers.get(conversationId) ?? 0) + 1);
      const entry = entries.get(conversationId);
      if (entry?.release) {
        clearTimeout(entry.release);
        entry.release = undefined;
      }
      return () => {
        const count = (keepers.get(conversationId) ?? 1) - 1;
        if (count > 0) keepers.set(conversationId, count);
        else {
          keepers.delete(conversationId);
          releaseUnkept(conversationId);
        }
      };
    },

    /**
     * Sends the turn, and follows its answer once the server took it: a failure to start it
     * (a message refused, an answer already being written) is thrown. A steer joins the answer
     * being written, which this page already follows: it opens no stream of its own.
     */
    async send(conversationId: string, input: TurnInput) {
      if (input.kind === 'steer') {
        await steerTurn(conversationId, input);
        return;
      }
      const abort = new AbortController();
      const chunks = await startTurn(conversationId, input, abort.signal);
      const entry: Entry = { state: { sent: true }, abort };
      open(conversationId, entry);
      void read(conversationId, entry, async () => chunks);
    },

    /** Follows the answer being written in the conversation, unless it is followed already. */
    follow(conversationId: string) {
      if (entries.has(conversationId)) return;
      const abort = new AbortController();
      const entry: Entry = { state: { sent: false }, abort };
      open(conversationId, entry);
      void read(conversationId, entry, () => followTurn(conversationId, abort.signal));
    },
  };
}

export type TurnStreams = ReturnType<typeof createTurnStreams>;

const streamsByClient = new WeakMap<QueryClient, TurnStreams>();

/** The answers followed with this query client: one set per page (and per test). */
export function turnStreamsOf(queryClient: QueryClient): TurnStreams {
  let streams = streamsByClient.get(queryClient);
  if (!streams) {
    streams = createTurnStreams(queryClient, { coalesce: true });
    streamsByClient.set(queryClient, streams);
  }
  return streams;
}
