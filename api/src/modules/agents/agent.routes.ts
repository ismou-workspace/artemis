import type { Platform } from '@ismou-workspace/app-server';
import {
  type Agent,
  AgentInputSchema,
  ARTEMIS_API_PATHS,
} from '@ismou-workspace/artemis-contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import { z } from 'zod';
import type { AgentService } from './agent.service';

export const AgentParamsSchema = z.object({ agentId: z.string() });

export interface AgentRoutesOptions {
  agentService: AgentService;
  requirePermissions: Platform['requirePermissions'];
}

/** The signed-in account's agents: listed, created, changed and deleted. */
export function createAgentRoutes({ agentService, requirePermissions }: AgentRoutesOptions) {
  return new Hono()
    .get(ARTEMIS_API_PATHS.agents, requirePermissions(), (context) =>
      context.json(agentService.list(context.get('current').account.id) satisfies Agent[]),
    )
    .post(
      ARTEMIS_API_PATHS.agents,
      requirePermissions(),
      validate('json', AgentInputSchema),
      (context) =>
        context.json(
          agentService.create(
            context.get('current').account.id,
            context.req.valid('json'),
          ) satisfies Agent,
        ),
    )
    .patch(
      ARTEMIS_API_PATHS.agent,
      requirePermissions(),
      validate('param', AgentParamsSchema),
      validate('json', AgentInputSchema),
      (context) =>
        context.json(
          agentService.update(
            context.get('current').account.id,
            context.req.valid('param').agentId,
            context.req.valid('json'),
          ) satisfies Agent,
        ),
    )
    .delete(
      ARTEMIS_API_PATHS.agent,
      requirePermissions(),
      validate('param', AgentParamsSchema),
      async (context) => {
        await agentService.delete(
          context.get('current').account.id,
          context.req.valid('param').agentId,
        );
        return context.body(null, 204);
      },
    );
}
