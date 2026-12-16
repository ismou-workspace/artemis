import { fetchJson } from '@ismou-workspace/app-client';
import { fillPath } from '@ismou-workspace/contracts';
import { ARTEMIS_API_PATHS, ConversationCompactionSchema } from '../index.ts';

/** The compaction of a conversation's version shown: administrators in developer mode only. */
export function fetchConversationCompaction(conversationId: string, signal?: AbortSignal) {
  return fetchJson(
    fillPath(ARTEMIS_API_PATHS.compaction, { conversationId }),
    ConversationCompactionSchema,
    { signal },
  );
}
