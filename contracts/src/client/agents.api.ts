import { fetchJson, fetchNoContent } from '@ismou-workspace/app-client';
import { fillPath } from '@ismou-workspace/contracts';
import { z } from 'zod';
import { type AgentInput, AgentSchema, ARTEMIS_API_PATHS } from '../index.ts';

const withId = (agentId: string) => fillPath(ARTEMIS_API_PATHS.agent, { agentId });

export function fetchAgents(signal?: AbortSignal) {
  return fetchJson(ARTEMIS_API_PATHS.agents, z.array(AgentSchema), { signal });
}

export function createAgent(input: AgentInput) {
  return fetchJson(ARTEMIS_API_PATHS.agents, AgentSchema, { method: 'POST', body: input });
}

/** Changes an agent's name, colour and form: never its conversation. */
export function updateAgent(agentId: string, input: AgentInput) {
  return fetchJson(withId(agentId), AgentSchema, { method: 'PATCH', body: input });
}

/** Deletes an agent with its conversation and their files. */
export function deleteAgent(agentId: string) {
  return fetchNoContent(withId(agentId), { method: 'DELETE' });
}
