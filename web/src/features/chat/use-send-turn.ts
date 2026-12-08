import type { TurnInput } from '@ismou-workspace/artemis-contracts';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { stopTurn } from '../../api/conversations.api';
import { conversationPath } from '../../app.paths';
import { useRefreshConversation } from '../conversations/use-conversations';
import { useTurnStreams } from './use-turn';

/**
 * Sends a message (new, or an edited one), or asks for an answer again, and follows the answer
 * as it is written. A new conversation (no `conversationId`) gets its id here (a UUID): as its
 * answer starts, the page moves to it, or `onStarted` is told it.
 */
export function useSendTurn(
  conversationId: string | undefined,
  onStarted?: (conversationId: string) => void,
) {
  const navigate = useNavigate();
  const streams = useTurnStreams();
  const refresh = useRefreshConversation();
  return useMutation({
    mutationFn: async (input: TurnInput) => {
      const id = conversationId ?? crypto.randomUUID();
      await streams.send(id, input);
      return id;
    },
    onSuccess: async (id) => {
      if (conversationId === undefined) {
        if (onStarted) onStarted(id);
        else navigate(conversationPath(id));
      }
      // The message sent, and the answer begun, as the server keeps them.
      await refresh(id);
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
