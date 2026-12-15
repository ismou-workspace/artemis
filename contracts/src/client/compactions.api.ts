import { fetchJson } from '@ismou-workspace/app-client';
import { fillPath } from '@ismou-workspace/contracts';
import { z } from 'zod';
import { ARTEMIS_API_PATHS, CompactionGroupSchema } from '../index.ts';

/** The compacted spans of a conversation's version shown: administrators in developer mode only. */
export function fetchCompactions(conversationId: string, signal?: AbortSignal) {
  return fetchJson(
    fillPath(ARTEMIS_API_PATHS.compactions, { conversationId }),
    z.array(CompactionGroupSchema),
    { signal },
  );
}
