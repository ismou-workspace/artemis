import type { SearchKind } from '@ismou-workspace/artemis-contracts';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useDebounce } from 'use-debounce';
import { fetchSearchResults } from '../../api/search.api';

/** How long typing settles before the query is searched. */
export const SEARCH_DEBOUNCE_MS = 250;

export const searchQueryKeys = {
  all: ['search'] as const,
  results: (query: string, kind: SearchKind | undefined) =>
    [...searchQueryKeys.all, query, kind ?? 'all'] as const,
};

/**
 * What the palette shows for `query`, once typing settles: the results of the query (narrowed to
 * `kind`), or the latest conversations. The last results stay while the next are searched.
 */
export function useSearch(query: string, kind: SearchKind | undefined, enabled: boolean) {
  const [settled] = useDebounce(query.trim(), SEARCH_DEBOUNCE_MS);
  const results = useQuery({
    queryKey: searchQueryKeys.results(settled, kind),
    queryFn: ({ signal }) => fetchSearchResults(settled, kind, signal),
    enabled,
    placeholderData: keepPreviousData,
  });
  return {
    results,
    /** The query the results shown answer. */
    settled,
    /** Typing hasn't settled yet, or its results are on their way. */
    loading: enabled && (settled !== query.trim() || results.isFetching),
  };
}
