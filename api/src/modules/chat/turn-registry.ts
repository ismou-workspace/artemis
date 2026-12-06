import type { TurnEvent } from '@ismou-workspace/artemis-contracts';

/** What a turn being written is told, and how it tells what happens. */
export interface TurnHandle {
  /** Aborted once someone stops the answer (or the server stops). */
  signal: AbortSignal;
  emit(event: TurnEvent): void;
}

export interface TurnIdentity {
  conversationId: string;
  /** The answer being written. */
  messageId: string;
  accountId: string;
}

interface RunningTurn extends TurnIdentity {
  /** Everything that happened so far, so a page opened late (or reloaded) catches up. */
  events: TurnEvent[];
  /** Readers waiting for the next event. */
  waiters: Set<() => void>;
  controller: AbortController;
  /** Settles once the turn ended, whatever happened. */
  finished: Promise<void>;
}

/**
 * The answers being written, one per conversation at most, kept in memory: what happened to
 * each so far, for the pages following them. A turn leaves once it ended; what it wrote is
 * saved by then.
 */
export function createTurnRegistry() {
  const turns = new Map<string, RunningTurn>();

  return {
    /**
     * Runs `run` in the background as the conversation's turn. It emits `end` last and never
     * rejects (it saves and reports its own failures): the registry forgets it once it settles.
     */
    start(identity: TurnIdentity, run: (handle: TurnHandle) => Promise<void>): void {
      const controller = new AbortController();
      const turn: RunningTurn = {
        ...identity,
        events: [],
        waiters: new Set(),
        controller,
        finished: Promise.resolve(),
      };
      const emit = (event: TurnEvent) => {
        turn.events.push(event);
        for (const wake of turn.waiters) wake();
        turn.waiters.clear();
      };
      turns.set(identity.conversationId, turn);
      turn.finished = run({ signal: controller.signal, emit }).finally(() => {
        turns.delete(identity.conversationId);
      });
    },

    find(conversationId: string): TurnIdentity | undefined {
      return turns.get(conversationId);
    },

    isRunning(conversationId: string): boolean {
      return turns.has(conversationId);
    },

    /**
     * The conversation's turn from its first event, then each one as it happens, until `end`
     * (or `signal` aborts); `undefined` when no answer is being written.
     */
    follow(conversationId: string, signal: AbortSignal): AsyncGenerator<TurnEvent> | undefined {
      const turn = turns.get(conversationId);
      if (!turn) return undefined;
      return (async function* () {
        let next = 0;
        while (!signal.aborted) {
          const pending = turn.events.slice(next);
          next = turn.events.length;
          for (const event of pending) {
            yield event;
            if (event.type === 'end') return;
          }
          await new Promise<void>((resolve) => {
            const wake = () => {
              signal.removeEventListener('abort', wake);
              turn.waiters.delete(wake);
              resolve();
            };
            turn.waiters.add(wake);
            signal.addEventListener('abort', wake, { once: true });
          });
        }
      })();
    },

    /** Stops the conversation's turn, if any, and waits until what it wrote is saved. */
    async stop(conversationId: string): Promise<void> {
      const turn = turns.get(conversationId);
      if (!turn) return;
      turn.controller.abort();
      await turn.finished;
    },

    /** Stops every turn (the server is stopping): each saves what it wrote, then ends. */
    stopAll(): Promise<void> {
      const running = [...turns.values()];
      for (const turn of running) turn.controller.abort();
      return Promise.all(running.map((turn) => turn.finished)).then(() => undefined);
    },
  };
}

export type TurnRegistry = ReturnType<typeof createTurnRegistry>;
