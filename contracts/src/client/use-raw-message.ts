import { useQuery } from '@tanstack/react-query';
import { fetchRawMessage } from './compaction.api.ts';

/** A person's message as the model is given it, for developer mode: read while it is shown. */
export function useRawMessage(conversationId: string, messageId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['raw-message', conversationId, messageId] as const,
    queryFn: ({ signal }) => fetchRawMessage(conversationId, messageId, signal),
    enabled,
    // What a computer gains or loses changes it: read again each time it is opened.
    gcTime: 0,
  });
}
