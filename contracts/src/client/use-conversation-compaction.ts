import { useQuery } from '@tanstack/react-query';
import { fetchConversationCompaction } from './compaction.api.ts';

/** While a span is being written, its status is read again this often. */
const COMPACTING_POLL_MS = 2_000;

/**
 * The compaction of a conversation's version shown, for developer mode. Keyed by the version's last
 * message and by whether an answer runs: each answer's end fetches it again, and while a span is
 * written (in the background, after the answer) it is fetched until the span is there.
 */
export function useConversationCompaction(
  conversationId: string,
  lastMessageId: string | undefined,
  running: boolean,
  enabled: boolean,
) {
  return useQuery({
    queryKey: ['compaction', conversationId, lastMessageId, running] as const,
    queryFn: ({ signal }) => fetchConversationCompaction(conversationId, signal),
    enabled,
    refetchInterval: (query) =>
      query.state.data?.status === 'compacting' ? COMPACTING_POLL_MS : false,
  });
}
