import { randomUUID } from 'node:crypto';
import type { TurnEvent, Wait, WaitAnswer } from '@ismou-workspace/artemis-contracts';

/** What a turn waits for, before the registry names it and gives it its end. */
export type WaitRequest = Wait extends infer Each
  ? Each extends Wait
    ? Omit<Each, 'id' | 'expiresAt'>
    : never
  : never;

/** What a turn being written is told, and how it tells what happens. */
export interface TurnHandle {
  /** Aborted once someone stops the answer (or the server stops). */
  signal: AbortSignal;
  emit(event: TurnEvent): void;
  /**
   * Waits for the person or a page, `timeoutMs` at most: their answer, or `undefined` once it
   * expired. Rejects when the turn stops. `onOpen` is told the wait as it opens.
   */
  wait(
    request: WaitRequest,
    timeoutMs: number,
    onOpen?: (wait: Wait) => void,
  ): Promise<WaitAnswer | undefined>;
}

export interface TurnIdentity {
  conversationId: string;
  /** The answer being written. */
  messageId: string;
  accountId: string;
}

/** How answering a wait went. */
export type WaitAnswerOutcome =
  /** Answered. */
  | 'answered'
  /** The turn waits for no such thing (it ended, or never waited for it). */
  | 'unknown'
  /** It was answered already, or ended. */
  | 'closed'
  /** The answer doesn't fit the wait: another kind, or another page's. */
  | 'mismatch';

interface OpenWait {
  wait: Wait;
  settle(answer: WaitAnswer | undefined): void;
}

interface RunningTurn extends TurnIdentity {
  /** Everything that happened so far, so a page opened late (or reloaded) catches up. */
  events: TurnEvent[];
  /** Readers waiting for the next event. */
  waiters: Set<() => void>;
  controller: AbortController;
  /** Settles once the turn ended, whatever happened. */
  finished: Promise<void>;
  /** What it waits for now, by id. */
  open: Map<string, OpenWait>;
  /** The waits it had, ended: answering one again is a conflict. */
  closed: Set<string>;
}

/** Whether `answer` fits `wait`: the same kind and, for a page action, the same page. */
function fits(wait: Wait, answer: WaitAnswer): boolean {
  if (wait.kind !== answer.kind) return false;
  return (
    wait.kind !== 'page-action' || (answer.kind === 'page-action' && answer.pageId === wait.pageId)
  );
}

/**
 * The answers being written, one per conversation at most, kept in memory: what happened to
 * each so far, for the pages following them, and what each waits for. A turn leaves once it
 * ended; what it wrote is saved by then.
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
        open: new Map(),
        closed: new Set(),
      };
      const emit = (event: TurnEvent) => {
        turn.events.push(event);
        for (const wake of turn.waiters) wake();
        turn.waiters.clear();
      };
      const wait: TurnHandle['wait'] = (request, timeoutMs, onOpen) => {
        const { signal } = controller;
        if (signal.aborted) return Promise.reject(signal.reason);
        const opened = {
          ...request,
          id: randomUUID(),
          expiresAt: new Date(Date.now() + timeoutMs).toISOString(),
        } as Wait;
        return new Promise<WaitAnswer | undefined>((resolve, reject) => {
          const end = () => {
            clearTimeout(timer);
            signal.removeEventListener('abort', stop);
            turn.open.delete(opened.id);
            turn.closed.add(opened.id);
            emit({ type: 'waited', waitId: opened.id });
          };
          const settle = (answer: WaitAnswer | undefined) => {
            end();
            resolve(answer);
          };
          const stop = () => {
            end();
            reject(signal.reason);
          };
          const timer = setTimeout(() => settle(undefined), timeoutMs);
          signal.addEventListener('abort', stop, { once: true });
          turn.open.set(opened.id, { wait: opened, settle });
          onOpen?.(opened);
          emit({ type: 'waiting', wait: opened });
        });
      };
      turns.set(identity.conversationId, turn);
      turn.finished = run({ signal: controller.signal, emit, wait }).finally(() => {
        turns.delete(identity.conversationId);
      });
    },

    find(conversationId: string): TurnIdentity | undefined {
      return turns.get(conversationId);
    },

    isRunning(conversationId: string): boolean {
      return turns.has(conversationId);
    },

    /** Answers what the conversation's turn waits for: once, and only with what fits it. */
    answer(conversationId: string, waitId: string, answer: WaitAnswer): WaitAnswerOutcome {
      const turn = turns.get(conversationId);
      const open = turn?.open.get(waitId);
      if (!open) return turn?.closed.has(waitId) ? 'closed' : 'unknown';
      if (!fits(open.wait, answer)) return 'mismatch';
      open.settle(answer);
      return 'answered';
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

    /** Stops the conversation's turn, if any (its waits end), and waits until what it wrote is saved. */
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
