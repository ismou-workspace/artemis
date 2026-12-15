import { useQuery } from '@tanstack/react-query';
import { fetchCompactions } from './compactions.api.ts';

/**
 * The compacted spans of a conversation's version shown, for developer mode. Keyed by the version's
 * last message, so a new message (which may have compacted a span) fetches them again.
 */
export function useCompactions(
  conversationId: string,
  lastMessageId: string | undefined,
  enabled: boolean,
) {
  return useQuery({
    queryKey: ['compactions', conversationId, lastMessageId] as const,
    queryFn: ({ signal }) => fetchCompactions(conversationId, signal),
    enabled,
  });
}
