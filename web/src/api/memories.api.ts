import { ARTEMIS_API_PATHS, MemoryPageSchema } from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { fetchJson, fetchNoContent } from '@ismou-workspace/web-kit';

export function fetchMemories(query: { q: string; offset: number }, signal?: AbortSignal) {
  const params = new URLSearchParams({ offset: String(query.offset) });
  if (query.q) params.set('q', query.q);
  return fetchJson(`${ARTEMIS_API_PATHS.memories}?${params}`, MemoryPageSchema, { signal });
}

export function forgetMemory(memoryId: string) {
  return fetchNoContent(fillPath(ARTEMIS_API_PATHS.memory, { memoryId }), { method: 'DELETE' });
}

export function forgetAllMemories() {
  return fetchNoContent(ARTEMIS_API_PATHS.memories, { method: 'DELETE' });
}
