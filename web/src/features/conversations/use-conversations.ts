import type { Conversation, ConversationUpdate } from '@ismou-workspace/artemis-contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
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

/** A conversation, the version shown. */
export function useConversation(conversationId: string | undefined) {
  return useQuery({
    queryKey: conversationQueryKeys.detail(conversationId ?? ''),
    queryFn: ({ signal }) => fetchConversation(conversationId ?? '', signal),
    // None for a conversation not started yet.
    enabled: conversationId !== undefined,
  });
}

/** Reads the conversation (and the list) again: after an answer, a rename, a deletion. */
export function useRefreshConversation() {
  const queryClient = useQueryClient();
  return useCallback(
    async (conversationId?: string) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: conversationQueryKeys.list() }),
        conversationId &&
          queryClient.invalidateQueries({ queryKey: conversationQueryKeys.detail(conversationId) }),
      ]);
    },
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
