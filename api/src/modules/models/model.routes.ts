import type { Platform } from '@ismou-workspace/app-server';
import {
  ARTEMIS_API_PATHS,
  ModelSelectionInputSchema,
  type ModelSettings,
} from '@ismou-workspace/artemis-contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import type { ModelCatalog } from './model-catalog';

export interface ModelRoutesOptions {
  models: Pick<ModelCatalog, 'settings' | 'select' | 'selectReasoning'>;
  /** Administrators of the platform's apps only. */
  requireAdministrator: Platform['requireAdministrator'];
}

/** The models the keys give, and the one that answers: administrators see and choose. */
export function createModelRoutes({ models, requireAdministrator }: ModelRoutesOptions) {
  return new Hono()
    .get(ARTEMIS_API_PATHS.models, requireAdministrator, async (context) => {
      context.header('Cache-Control', 'no-store');
      return context.json((await models.settings(context.req.raw.signal)) satisfies ModelSettings);
    })
    .put(
      ARTEMIS_API_PATHS.models,
      requireAdministrator,
      validate('json', ModelSelectionInputSchema),
      async (context) => {
        const { chat, reasoning } = context.req.valid('json');
        if (chat !== undefined) await models.select('chat', chat);
        if (reasoning) await models.selectReasoning(reasoning.ref, reasoning.level);
        return context.json((await models.settings()) satisfies ModelSettings);
      },
    );
}
