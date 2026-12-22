import { randomUUID } from 'node:crypto';
import type {
  EffortChoice,
  MessageMetadata,
  Preparation,
  Wait,
  WaitAnswer,
} from '@ismou-workspace/artemis-contracts';
import type { AssistantPart } from '../conversations/answer-parts';
import type { Steer } from '../conversations/message-content';

/**
 * What happens to an answer as it is written. Streams tell it as UI message chunks
 * (`createUIChunkWriter`).
 */
export type TurnEvent =
  /** The part at `index` starts, or changes (a tool finished): it replaces what was there. */
  | { type: 'part'; index: number; part: AssistantPart }
  /** More text for the text or thinking part at `index`. */
  | { type: 'delta'; index: number; text: string }
  /** The person sent a message, which waits for the answer's next step to join it. */
  | { type: 'queued'; steer: Steer }
  /** What the model needs to be asked was read. */
  | { type: 'preparation'; preparation: Preparation }
  /** The decision model chose how hard the answer is reasoned. */
  | { type: 'effort'; choice: EffortChoice }
  /** The conversation got its title. */
  | { type: 'title'; title: string }
  /** The answer waits for the person or a page (`turnWait` answers it). */
  | { type: 'waiting'; wait: Wait }
  /** A wait ended: answered, expired, or the answer stopped. */
  | { type: 'waited'; waitId: string }
  /** The answer ended, saved whole. */
  | {
      type: 'end';
      status: 'complete' | 'stopped' | 'failed';
      error: string | null;
      promptTokens: number | null;
    };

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
  /**
   * The steers sent since the last drain, oldest first, taken out of the inbox: the answer
   * writes them in at its next step boundary, or at its end.
   */
  drainSteers(): Steer[];
  /** The last drain: what is sent afterwards is refused, as with no answer being written. */
  closeSteers(): Steer[];
}

export interface TurnIdentity {
  conversationId: string;
  /** The answer being written. */
  messageId: string;
  accountId: string;
  /** What clients are told of the answer as it starts. */
  metadata: MessageMetadata;
}

/** How a turn ended, as the registry tells it once the turn is gone. */
export interface TurnEnding {
  /** Some stream followed it as it ended. */
  followed: boolean;
  /** Its `end` status; `undefined` when it ended without one. */
  status: Extract<TurnEvent, { type: 'end' }>['status'] | undefined;
}

export interface TurnRegistryOptions {
  /**
   * A turn ended, saved, and no longer running: some stream followed it to its end, or none did.
   */
  onEnd?(identity: TurnIdentity, ending: TurnEnding): void;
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
  /** How many streams follow it now. */
  followers: number;
  /** Some stream followed it as it ended. */
  followedAtEnd: boolean;
  /** The status of its `end` event, once it is written. */
  endStatus: TurnEnding['status'];
  /** What was sent while it runs, not yet written into the answer. */
  inbox: Steer[];
  /** The answer took its last steers: none can join it anymore. */
  closedToSteers: boolean;
  emit(event: TurnEvent): void;
}

/** Follows a turn: what `follow` gives, even once it ended (its events replay). */
export type FollowTurn = (signal: AbortSignal) => AsyncGenerator<TurnEvent>;

/** A turn being written: who it is, and how to follow it. */
export interface FollowableTurn {
  identity: TurnIdentity;
  follow: FollowTurn;
}

/**
 * The turn from its first event, then each one as it happens, until `end` (or `signal` aborts).
 * It counts as followed from now.
 */
function followTurn(turn: RunningTurn, signal: AbortSignal): AsyncGenerator<TurnEvent> {
  turn.followers++;
  return (async function* () {
    try {
      let next = 0;
      while (!signal.aborted) {
        const pending = turn.events.slice(next);
        next = turn.events.length;
        for (const event of pending) {
          yield event;
          if (event.type === 'end') return;
        }
        // Events may have come while the reader took the last ones: they are read before waiting,
        // since a wake-up sent meanwhile is gone.
        if (turn.events.length !== next) continue;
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
    } finally {
      turn.followers--;
    }
  })();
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
export function createTurnRegistry({ onEnd }: TurnRegistryOptions = {}) {
  const turns = new Map<string, RunningTurn>();

  return {
    /**
     * Runs `run` in the background as the conversation's turn. It emits `end` last and never
     * rejects (it saves and reports its own failures): the registry forgets it once it settles.
     */
    start(identity: TurnIdentity, run: (handle: TurnHandle) => Promise<void>): FollowableTurn {
      const controller = new AbortController();
      const turn: RunningTurn = {
        ...identity,
        events: [],
        waiters: new Set(),
        controller,
        finished: Promise.resolve(),
        open: new Map(),
        closed: new Set(),
        followers: 0,
        followedAtEnd: false,
        endStatus: undefined,
        inbox: [],
        closedToSteers: false,
        emit: (event) => emit(event),
      };
      const emit = (event: TurnEvent) => {
        if (event.type === 'end') {
          turn.followedAtEnd = turn.followers > 0;
          turn.endStatus = event.status;
        }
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
      const drainSteers = () => turn.inbox.splice(0);
      const closeSteers = () => {
        turn.closedToSteers = true;
        return drainSteers();
      };
      turns.set(identity.conversationId, turn);
      turn.finished = run({
        signal: controller.signal,
        emit,
        wait,
        drainSteers,
        closeSteers,
      }).finally(() => {
        turns.delete(identity.conversationId);
        onEnd?.(identity, { followed: turn.followedAtEnd, status: turn.endStatus });
      });
      return { identity, follow: (signal) => followTurn(turn, signal) };
    },

    /** The conversation's turn, when an answer is being written. */
    find(conversationId: string): FollowableTurn | undefined {
      const turn = turns.get(conversationId);
      if (!turn) return undefined;
      const { conversationId: id, messageId, accountId, metadata } = turn;
      return {
        identity: { conversationId: id, messageId, accountId, metadata },
        follow: (signal) => followTurn(turn, signal),
      };
    },

    isRunning(conversationId: string): boolean {
      return turns.has(conversationId);
    },

    /**
     * Sends a steer to the conversation's turn: it joins the inbox, written in by the answer at
     * its next step. `false` when no answer is being written.
     */
    steer(conversationId: string, steer: Steer): boolean {
      const turn = turns.get(conversationId);
      if (!turn || turn.closedToSteers || turn.controller.signal.aborted) return false;
      turn.inbox.push(steer);
      // Told to every page following the answer, a reloaded one included: it waits there.
      turn.emit({ type: 'queued', steer });
      return true;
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
