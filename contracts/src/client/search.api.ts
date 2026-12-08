import { fetchJson } from '@ismou-workspace/app-client';
import { ARTEMIS_API_PATHS, type SearchKind, SearchResultsSchema } from '../index.ts';

/**
 * Searches the account's conversations and messages: the first results of each kind, or of
 * `kind`; with no query, the latest conversations.
 */
export function fetchSearchResults(query: string, kind?: SearchKind, signal?: AbortSignal) {
  const params = new URLSearchParams({ q: query });
  if (kind) params.set('kind', kind);
  return fetchJson(`${ARTEMIS_API_PATHS.search}?${params}`, SearchResultsSchema, { signal });
}
