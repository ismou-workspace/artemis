import type { Platform } from '@ismou-workspace/app-server';
import {
  ARTEMIS_API_PATHS,
  type Capabilities,
  FeatureInputSchema,
  FeatureSchema,
  type FeatureSetting,
  ServiceInputSchema,
  ServiceRegionInputSchema,
  ServiceSchema,
  type ServiceSetting,
} from '@ismou-workspace/artemis-contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import { z } from 'zod';
import type { ServiceSettingsService } from './service-settings.service';

export interface ServiceSettingsRoutesOptions {
  settingsService: ServiceSettingsService;
  requirePermissions: Platform['requirePermissions'];
  /** Administrators of the platform's apps only. */
  requireAdministrator: Platform['requireAdministrator'];
}

const FeatureParamsSchema = z.object({ feature: FeatureSchema });

const ServiceParamsSchema = z.object({ service: ServiceSchema });

const ServiceKeyParamsSchema = z.object({ service: ServiceSchema, keyId: z.string().min(1) });

/**
 * The outside services Artemis reaches: what every account learns of them (which ones it can
 * use), and what administrators see and set of them (never a key, only its last characters).
 */
export function createServiceSettingsRoutes({
  settingsService,
  requirePermissions,
  requireAdministrator,
}: ServiceSettingsRoutesOptions) {
  return new Hono()
    .get(ARTEMIS_API_PATHS.capabilities, requirePermissions(), (context) =>
      context.json(settingsService.capabilities() satisfies Capabilities),
    )
    .get(ARTEMIS_API_PATHS.features, requireAdministrator, (context) => {
      context.header('Cache-Control', 'no-store');
      return context.json(settingsService.features() satisfies FeatureSetting[]);
    })
    .put(
      ARTEMIS_API_PATHS.feature,
      requireAdministrator,
      validate('param', FeatureParamsSchema),
      validate('json', FeatureInputSchema),
      (context) =>
        context.json(
          settingsService.select(
            context.req.valid('param').feature,
            context.req.valid('json').provider,
          ) satisfies FeatureSetting[],
        ),
    )
    .put(
      ARTEMIS_API_PATHS.serviceRegion,
      requireAdministrator,
      validate('param', ServiceParamsSchema),
      validate('json', ServiceRegionInputSchema),
      (context) =>
        context.json(
          settingsService.setRegion(
            context.req.valid('param').service,
            context.req.valid('json').region,
          ) satisfies ServiceSetting,
        ),
    )
    .get(ARTEMIS_API_PATHS.services, requireAdministrator, (context) => {
      context.header('Cache-Control', 'no-store');
      return context.json(settingsService.settings() satisfies ServiceSetting[]);
    })
    .put(
      ARTEMIS_API_PATHS.service,
      requireAdministrator,
      validate('param', ServiceParamsSchema),
      validate('json', ServiceInputSchema),
      (context) => {
        const setting = settingsService.update(
          context.req.valid('param').service,
          context.req.valid('json'),
          context.get('current').account.id,
        );
        return context.json(setting satisfies ServiceSetting);
      },
    )
    .delete(
      ARTEMIS_API_PATHS.service,
      requireAdministrator,
      validate('param', ServiceParamsSchema),
      (context) => {
        settingsService.clear(context.req.valid('param').service);
        return context.body(null, 204);
      },
    )
    .delete(
      ARTEMIS_API_PATHS.serviceKey,
      requireAdministrator,
      validate('param', ServiceKeyParamsSchema),
      (context) => {
        const { service, keyId } = context.req.valid('param');
        return context.json(settingsService.removeKey(service, keyId) satisfies ServiceSetting);
      },
    );
}
