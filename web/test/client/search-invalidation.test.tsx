import {
  conversationQueryKeys,
  searchQueryKeys,
  useDeleteAllConversations,
  useDeleteConversation,
  useUpdateConversation,
} from '@ismou-workspace/artemis-contracts/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

/** The server's answers: a conversation renamed, the deletions (no content). */
const GARDEN = {
  id: 'garden',
  title: 'Garden plans',
  isMain: false,
  updatedAt: '2026-11-02T10:00:00.000Z',
  running: false,
  unread: false,
};

function stubServer(body?: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      body === undefined ? new Response(null, { status: 204 }) : Response.json(body),
    ),
  );
}

/** A mutation hook in a client, and the client's invalidations. */
function renderMutation<T>(useMutationHook: () => T) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(useMutationHook, { wrapper });
  return { result, invalidate };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/**
 * The search palette's results are keyed under `searchQueryKeys.all`: a change of the
 * conversations it may find must read them again.
 */
describe('the search results, after a change of the account', () => {
  it('reads them again once a conversation is renamed', async () => {
    stubServer(GARDEN);
    const { result, invalidate } = renderMutation(useUpdateConversation);

    await act(() =>
      result.current.mutateAsync({ conversationId: 'garden', update: { title: 'Garden 2026' } }),
    );

    expect(invalidate).toHaveBeenCalledWith({ queryKey: searchQueryKeys.all });
  });

  it('reads them again once a conversation is deleted', async () => {
    stubServer();
    const { result, invalidate } = renderMutation(useDeleteConversation);

    await act(() => result.current.mutateAsync('garden'));

    expect(invalidate).toHaveBeenCalledWith({ queryKey: searchQueryKeys.all });
  });

  it('reads the conversations again, and the search, once all are deleted', async () => {
    stubServer();
    const { result, invalidate } = renderMutation(useDeleteAllConversations);

    await act(() => result.current.mutateAsync());

    expect(invalidate).toHaveBeenCalledWith({ queryKey: conversationQueryKeys.all });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: searchQueryKeys.all });
  });
});
