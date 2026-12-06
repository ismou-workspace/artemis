import type { Platform } from '@ismou-workspace/app-server';
import {
  ARTEMIS_API_PATHS,
  type Preferences,
  PreferencesInputSchema,
} from '@ismou-workspace/artemis-contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import type { PreferencesService } from './preferences.service';

export interface PreferencesRoutesOptions {
  preferencesService: PreferencesService;
  requirePermissions: Platform['requirePermissions'];
}

/** The signed-in account's own preferences. */
export function createPreferencesRoutes({
  preferencesService,
  requirePermissions,
}: PreferencesRoutesOptions) {
  return new Hono()
    .get(ARTEMIS_API_PATHS.preferences, requirePermissions(), (context) =>
      context.json(preferencesService.get(context.get('current').account.id) satisfies Preferences),
    )
    .put(
      ARTEMIS_API_PATHS.preferences,
      requirePermissions(),
      validate('json', PreferencesInputSchema),
      (context) => {
        const preferences = preferencesService.update(
          context.get('current').account.id,
          context.req.valid('json'),
        );
        return context.json(preferences satisfies Preferences);
      },
    );
}
