import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import type { ArtemisUIMessage, TurnInput } from '../index.ts';
import { stopTurn } from './conversations.api.ts';
import { type TurnStreams, turnStreamsOf } from './turn-streams.ts';
import { conversationQueryKeys, useRefreshConversation } from './use-conversations.ts';

/** The answers this client follows as they are written. */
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

/**
 * Sends a message (new, or an edited one), or asks for an answer again, and follows the answer
 * as it is written. A new conversation (no `conversationId`) gets its id here (a UUID): as its
 * answer starts, `onStarted` is told it (the client shows it).
 */
export function useSendTurn(
  conversationId: string | undefined,
  onStarted: (conversationId: string) => void,
) {
  const streams = useTurnStreams();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: TurnInput) => {
      const id = conversationId ?? crypto.randomUUID();
      await streams.send(id, input);
      return id;
    },
    onSuccess: (id) => {
      if (conversationId === undefined) onStarted(id);
      // The conversation is not read while its answer is written: the stream tells it, and the page
      // reads the conversation once the answer ends (a read in between would only re-render the
      // thread for what it already shows). The list shows the conversation, and its new place.
      void queryClient.invalidateQueries({ queryKey: conversationQueryKeys.list() });
    },
  });
}

/** Stops the answer being written, keeping what was written. */
export function useStopTurn() {
  const refresh = useRefreshConversation();
  return useMutation({
    mutationFn: stopTurn,
    onSuccess: (_result, conversationId) => refresh(conversationId),
  });
}
