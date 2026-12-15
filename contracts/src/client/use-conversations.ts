import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import {
  ARTEMIS_TOPICS,
  type Conversation,
  type ConversationSummary,
  type ConversationUpdate,
} from '../index.ts';
import {
  deleteConversation,
  fetchConversation,
  fetchConversations,
  selectBranch,
  updateConversation,
} from './conversations.api.ts';
import { searchQueryKeys } from './use-search.ts';

/** The queries of the account's conversations: their root is their live topic. */
export const conversationQueryKeys = {
  all: [ARTEMIS_TOPICS.conversations] as const,
  list: () => [...conversationQueryKeys.all, 'list'] as const,
  detail: (conversationId: string) => [...conversationQueryKeys.all, conversationId] as const,
};

/** The account's Artemis conversations (not an agent's), latest first: the search history. */
export function useConversations() {
  return useQuery({
    queryKey: conversationQueryKeys.list(),
    queryFn: ({ signal }) => fetchConversations(signal),
  });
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

/** `refreshConversation`, in the client's query client. */
export function useRefreshConversation() {
  const queryClient = useQueryClient();
  return useCallback(
    (conversationId?: string) => refreshConversation(queryClient, conversationId),
    [queryClient],
  );
}

/** Renames an Artemis conversation. */
export function useUpdateConversation() {
  const queryClient = useQueryClient();
  const refresh = useRefreshConversation();
  return useMutation({
    mutationFn: ({
      conversationId,
      update,
    }: {
      conversationId: string;
      update: ConversationUpdate;
    }) => updateConversation(conversationId, update),
    onSuccess: (_summary, { conversationId }) =>
      Promise.all([
        refresh(conversationId),
        queryClient.invalidateQueries({ queryKey: searchQueryKeys.all }),
      ]),
  });
}

/** Deletes an Artemis conversation with its files. */
export function useDeleteConversation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteConversation,
    onSuccess: (_result, conversationId) => {
      queryClient.removeQueries({ queryKey: conversationQueryKeys.detail(conversationId) });
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: conversationQueryKeys.list() }),
        queryClient.invalidateQueries({ queryKey: searchQueryKeys.all }),
      ]);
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
