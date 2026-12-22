import { fetchJson } from '@ismou-workspace/app-client';
import { fillPath } from '@ismou-workspace/contracts';
import { ARTEMIS_API_PATHS, ConversationCompactionSchema, RawMessageSchema } from '../index.ts';

/** A person's message as the model is given it: administrators in developer mode only. */
export function fetchRawMessage(conversationId: string, messageId: string, signal?: AbortSignal) {
  return fetchJson(
    fillPath(ARTEMIS_API_PATHS.rawMessage, { conversationId, messageId }),
    RawMessageSchema,
    { signal },
  );
}

/** The compaction of a conversation's version shown: administrators in developer mode only. */
export function fetchConversationCompaction(conversationId: string, signal?: AbortSignal) {
  return fetchJson(
    fillPath(ARTEMIS_API_PATHS.compaction, { conversationId }),
    ConversationCompactionSchema,
    { signal },
  );
}
