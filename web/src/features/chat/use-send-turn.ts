import type { TurnInput } from '@ismou-workspace/artemis-contracts';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { startTurn, stopTurn } from '../../api/conversations.api';
import { conversationPath } from '../../app.paths';
import { useRefreshConversation } from '../conversations/use-conversations';

/**
 * Starts an answer: to a new message, an edited one, or the same message again. In a new
 * conversation (no `conversationId`), the page moves to it.
 */
export function useSendTurn(conversationId: string | undefined) {
  const navigate = useNavigate();
  const refresh = useRefreshConversation();
  return useMutation({
    mutationFn: (input: TurnInput) => startTurn(conversationId, input),
    onSuccess: async (started) => {
      if (conversationId === undefined) navigate(conversationPath(started.conversationId));
      await refresh(started.conversationId);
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
