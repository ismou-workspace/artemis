import { useQueries, useQuery } from '@tanstack/react-query';
import { lookUpProduct, searchImages } from '../../api/visuals.api';

/** What the web gives stays as it is for a long while: Artemis keeps it a day at least. */
const VISUALS_STALE_TIME_MS = 60 * 60 * 1000;

/** Pictures found on the web, `count` for each query. */
export function useImageSearches(queries: readonly string[], count: number) {
  return useQueries({
    queries: queries.map((query) => ({
      queryKey: ['visuals', 'images', query, count],
      queryFn: ({ signal }: { signal: AbortSignal }) => searchImages(query, count, signal),
      staleTime: VISUALS_STALE_TIME_MS,
      retry: false,
    })),
  });
}

/** A product's page and picture. */
export function useProductLookup(name: string, link: string | undefined) {
  return useQuery({
    queryKey: ['visuals', 'product', name, link ?? null],
    queryFn: ({ signal }) => lookUpProduct(name, link, signal),
    staleTime: VISUALS_STALE_TIME_MS,
    retry: false,
  });
}
