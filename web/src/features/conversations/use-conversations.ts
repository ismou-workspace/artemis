import type {
  Conversation,
  ConversationSummary,
  ConversationUpdate,
} from '@ismou-workspace/artemis-contracts';
import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';
import {
  deleteConversation,
  fetchConversation,
  fetchConversations,
  selectBranch,
  updateConversation,
} from '../../api/conversations.api';

export const conversationQueryKeys = {
  all: ['conversations'] as const,
  list: () => [...conversationQueryKeys.all, 'list'] as const,
  detail: (conversationId: string) => [...conversationQueryKeys.all, conversationId] as const,
};

/** The account's conversations, latest first. */
export function useConversations() {
  return useQuery({
    queryKey: conversationQueryKeys.list(),
    queryFn: ({ signal }) => fetchConversations(signal),
  });
}

/**
 * Reads the list again whenever the page comes back into view (its tab shown, its window
 * focused): no list is pushed, and answers end meanwhile.
 */
export function useConversationsOnReturn() {
  const queryClient = useQueryClient();
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      // Both events come as a tab is shown again: one reading will do.
      void queryClient.invalidateQueries(
        { queryKey: conversationQueryKeys.list() },
        { cancelRefetch: false },
      );
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [queryClient]);
}

/** A conversation, the version shown. Shown, it is read: its answers are no longer new. */
export function useConversation(conversationId: string | undefined) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: conversationQueryKeys.detail(conversationId ?? ''),
    queryFn: async ({ signal }) => {
      const conversation = await fetchConversation(conversationId ?? '', signal);
      // The server cleared its mark as it gave it.
      queryClient.setQueryData<ConversationSummary[]>(conversationQueryKeys.list(), (list) =>
        list?.map((summary) =>
          summary.id === conversation.id && summary.unread
            ? { ...summary, unread: false }
            : summary,
        ),
      );
      return conversation;
    },
    // None for a conversation not started yet.
    enabled: conversationId !== undefined,
  });
}

/** Reads the conversation (and the list) again: after an answer, a rename, a deletion. */
export async function refreshConversation(queryClient: QueryClient, conversationId?: string) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: conversationQueryKeys.list() }),
    conversationId &&
      queryClient.invalidateQueries({ queryKey: conversationQueryKeys.detail(conversationId) }),
  ]);
}

/** `refreshConversation`, in the page's query client. */
export function useRefreshConversation() {
  const queryClient = useQueryClient();
  return useCallback(
    (conversationId?: string) => refreshConversation(queryClient, conversationId),
    [queryClient],
  );
}

/** Renames a conversation, or moves it into a project or out of it. */
export function useUpdateConversation() {
  const refresh = useRefreshConversation();
  return useMutation({
    mutationFn: ({
      conversationId,
      update,
    }: {
      conversationId: string;
      update: ConversationUpdate;
    }) => updateConversation(conversationId, update),
    onSuccess: (_summary, { conversationId }) => refresh(conversationId),
  });
}

export function useDeleteConversation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteConversation,
    onSuccess: (_result, conversationId) => {
      queryClient.removeQueries({ queryKey: conversationQueryKeys.detail(conversationId) });
      return queryClient.invalidateQueries({ queryKey: conversationQueryKeys.list() });
    },
  });
}

/** Shows another version of a message: the conversation comes back, going on from it. */
export function useSelectBranch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ conversationId, messageId }: { conversationId: string; messageId: string }) =>
      selectBranch(conversationId, messageId),
    onSuccess: (conversation: Conversation) =>
      queryClient.setQueryData(conversationQueryKeys.detail(conversation.id), conversation),
  });
}
