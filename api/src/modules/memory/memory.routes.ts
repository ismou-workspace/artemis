import type { Platform } from '@ismou-workspace/app-server';
import {
  ARTEMIS_API_PATHS,
  type MemoryPage,
  MemoryQuerySchema,
} from '@ismou-workspace/artemis-contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import { z } from 'zod';
import type { MemoryService } from './memory.service';

const MemoryParamsSchema = z.object({ memoryId: z.string() });

export interface MemoryRoutesOptions {
  memoryService: MemoryService;
  requirePermissions: Platform['requirePermissions'];
}

/** What Artemis remembers of the signed-in account, and what it forgets. */
export function createMemoryRoutes({ memoryService, requirePermissions }: MemoryRoutesOptions) {
  return new Hono()
    .get(
      ARTEMIS_API_PATHS.memories,
      requirePermissions(),
      validate('query', MemoryQuerySchema),
      async (context) => {
        const page = await memoryService.list(
          context.get('current').account.id,
          context.req.valid('query'),
        );
        context.header('Cache-Control', 'no-store');
        return context.json(page satisfies MemoryPage);
      },
    )
    .delete(ARTEMIS_API_PATHS.memories, requirePermissions(), async (context) => {
      await memoryService.forgetAll(context.get('current').account.id);
      return context.body(null, 204);
    })
    .delete(
      ARTEMIS_API_PATHS.memory,
      requirePermissions(),
      validate('param', MemoryParamsSchema),
      async (context) => {
        await memoryService.forget(
          context.get('current').account.id,
          context.req.valid('param').memoryId,
        );
        return context.body(null, 204);
      },
    );
}
