import { useSendTurn as useSendClientTurn } from '@ismou-workspace/artemis-contracts/client';
import { useNavigate } from 'react-router';
import { conversationPath } from '../../app.paths';

/**
 * `useSendTurn` of the client, on a page: a new conversation's page opens as its answer starts,
 * unless `onStarted` is told it instead (the assistant's dock).
 */
export function useSendTurn(
  conversationId: string | undefined,
  onStarted?: (conversationId: string) => void,
) {
  const navigate = useNavigate();
  return useSendClientTurn(conversationId, onStarted ?? ((id) => navigate(conversationPath(id))));
}
