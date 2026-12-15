import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type Agent, type AgentInput, ARTEMIS_TOPICS } from '../index.ts';
import { createAgent, deleteAgent, fetchAgents, updateAgent } from './agents.api.ts';
import { conversationQueryKeys } from './use-conversations.ts';
import { searchQueryKeys } from './use-search.ts';

/** The queries of the account's agents: their root is their live topic. */
export const agentQueryKeys = {
  all: [ARTEMIS_TOPICS.agents] as const,
  list: () => [...agentQueryKeys.all, 'list'] as const,
};

/** The account's agents, latest first. */
export function useAgents() {
  return useQuery({
    queryKey: agentQueryKeys.list(),
    queryFn: ({ signal }) => fetchAgents(signal),
  });
}

/** Creates an agent, or changes one (`agent`). */
export function useSaveAgent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ agent, input }: { agent?: Agent; input: AgentInput }) =>
      agent ? updateAgent(agent.id, input) : createAgent(input),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: agentQueryKeys.list() }),
        queryClient.invalidateQueries({ queryKey: searchQueryKeys.all }),
      ]),
  });
}

/** Deletes an agent with its conversation: the conversations are read again too. */
export function useDeleteAgent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteAgent,
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: agentQueryKeys.list() }),
        queryClient.invalidateQueries({ queryKey: conversationQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: searchQueryKeys.all }),
      ]),
  });
}
