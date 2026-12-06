import type { Platform } from '@ismou-workspace/app-server';
import {
  ARTEMIS_API_PATHS,
  type MemoryFile,
  type MemoryFileContent,
  MemoryFileInputSchema,
} from '@ismou-workspace/artemis-contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import { z } from 'zod';
import type { MemoryService } from './memory.service';

const MemoryFileParamsSchema = z.object({ fileId: z.string() });

export interface MemoryRoutesOptions {
  memoryService: MemoryService;
  requirePermissions: Platform['requirePermissions'];
}

/** What the assistant remembers of the signed-in account: read, changed or forgotten. */
export function createMemoryRoutes({ memoryService, requirePermissions }: MemoryRoutesOptions) {
  return new Hono()
    .get(ARTEMIS_API_PATHS.memoryFiles, requirePermissions(), (context) => {
      context.header('Cache-Control', 'no-store');
      return context.json(
        memoryService.list(context.get('current').account.id) satisfies MemoryFile[],
      );
    })
    .delete(ARTEMIS_API_PATHS.memoryFiles, requirePermissions(), (context) => {
      memoryService.forgetAll(context.get('current').account.id);
      return context.body(null, 204);
    })
    .get(
      ARTEMIS_API_PATHS.memoryFile,
      requirePermissions(),
      validate('param', MemoryFileParamsSchema),
      (context) => {
        context.header('Cache-Control', 'no-store');
        const file = memoryService.get(
          context.get('current').account.id,
          context.req.valid('param').fileId,
        );
        return context.json(file satisfies MemoryFileContent);
      },
    )
    .put(
      ARTEMIS_API_PATHS.memoryFile,
      requirePermissions(),
      validate('param', MemoryFileParamsSchema),
      validate('json', MemoryFileInputSchema),
      (context) => {
        const file = memoryService.write(
          context.get('current').account.id,
          context.req.valid('param').fileId,
          context.req.valid('json').content,
        );
        return context.json(file satisfies MemoryFile);
      },
    )
    .delete(
      ARTEMIS_API_PATHS.memoryFile,
      requirePermissions(),
      validate('param', MemoryFileParamsSchema),
      (context) => {
        memoryService.forget(context.get('current').account.id, context.req.valid('param').fileId);
        return context.body(null, 204);
      },
    );
}
