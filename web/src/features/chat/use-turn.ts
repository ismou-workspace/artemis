import type { ArtemisUIMessage } from '@ismou-workspace/artemis-contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { type TurnStreams, turnStreamsOf } from './turn-streams';

/** The answers this page follows as they are written. */
export function useTurnStreams(): TurnStreams {
  return turnStreamsOf(useQueryClient());
}

/**
 * Keeps the stream of the conversation's answer open while the page shows it, even before its
 * conversation is read (a new one, the page just moved to).
 */
export function useKeepTurn(conversationId: string | undefined) {
  const streams = useTurnStreams();
  useEffect(
    () => (conversationId === undefined ? undefined : streams.keep(conversationId)),
    [streams, conversationId],
  );
}

export interface Turn {
  /** The answer being written, as written so far; none while none is followed. */
  answer?: ArtemisUIMessage;
  /** An answer is being written in the conversation. */
  running: boolean;
}

/**
 * The answer being written in the conversation, as it is written: the one this page sent, or
 * the one the conversation shows `running` (a page opened late catches up, from its start). Once
 * it ends, the conversation is read again, holding the answer whole, and `answer` goes.
 */
export function useTurn(conversationId: string | undefined, running: boolean): Turn {
  const streams = useTurnStreams();
  useKeepTurn(conversationId);
  const subscribe = useCallback(
    (listener: () => void) =>
      conversationId === undefined ? () => {} : streams.subscribe(conversationId, listener),
    [streams, conversationId],
  );
  const stream = useSyncExternalStore(subscribe, () =>
    conversationId === undefined ? undefined : streams.get(conversationId),
  );
  const followed = stream !== undefined;

  useEffect(() => {
    if (conversationId !== undefined && running && !followed) streams.follow(conversationId);
  }, [streams, conversationId, running, followed]);

  const answer = stream?.answer;
  return {
    answer,
    running: answer ? answer.metadata?.status === 'running' : running || stream?.sent === true,
  };
}
