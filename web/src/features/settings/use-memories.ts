import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { fetchMemories, forgetAllMemories, forgetMemory } from '../../api/memories.api';

const MEMORIES_QUERY_KEY = ['memories'] as const;

/** What Artemis remembers about the account, matching `q`, a page at a time. */
export function useMemories(q: string) {
  return useInfiniteQuery({
    queryKey: [...MEMORIES_QUERY_KEY, q],
    queryFn: ({ pageParam, signal }) => fetchMemories({ q, offset: pageParam }, signal),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((count, page) => count + page.memories.length, 0);
      return loaded < last.total && last.memories.length > 0 ? loaded : undefined;
    },
  });
}

function useRefresh() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: MEMORIES_QUERY_KEY });
}

export function useForgetMemory() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: forgetMemory, onSuccess: refresh });
}

export function useForgetAllMemories() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: forgetAllMemories, onSuccess: refresh });
}
