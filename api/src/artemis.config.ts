import { resolve } from 'node:path';
import {
  appUrlVariable,
  originVariable,
  parseEnvironment,
  portVariable,
  webRootVariable,
} from '@ismou-workspace/server-kit';
import { z } from 'zod';
import type { ServiceSeed, ServiceSeeds } from './modules/settings/service-settings.service';

/** A variable that may be left out, or empty. */
const optionalText = () =>
  z
    .string()
    .optional()
    .transform((value) => value?.trim() || undefined);

/** A base URL that may be left out, or empty: its path kept, without trailing slash. */
const optionalBaseUrl = () =>
  optionalText().pipe(
    z
      .url({ protocol: /^https?$/ })
      .transform((value) => {
        const url = new URL(value);
        return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
      })
      .optional(),
  );

/** A service reached by its key alone, when the environment names one. */
const keySeed = (key: string | undefined): ServiceSeed | undefined => (key ? { key } : undefined);

// Defaults are relative to this module, which resolves identically from `src/` and bundled `dist/`.
const ArtemisEnvironmentSchema = z.object({
  PORT: portVariable(4600),
  /** Public URL of the app, as enrolled by the core: an origin, maybe with a base path. */
  PUBLIC_URL: appUrlVariable(),
  /** Origin of the core this app trusts. */
  CORE_URL: originVariable(),
  /** Where this server reaches the core directly (the core runs it, on the loopback interface). */
  CORE_INTERNAL_URL: originVariable().optional(),
  /*
   * The outside services, set by administrators in Artemis's settings. When these name one that
   * is not set yet, Artemis starts with it (a deployment configured once).
   */
  ANTHROPIC_API_KEY: optionalText(),
  HINDSIGHT_URL: optionalBaseUrl(),
  HINDSIGHT_API_KEY: optionalText(),
  E2B_API_KEY: optionalText(),
  /** A self-hosted E2B: its API, and where its sandboxes are reached when elsewhere. */
  E2B_API_URL: optionalBaseUrl(),
  E2B_SANDBOX_URL: optionalBaseUrl(),
  EXA_API_KEY: optionalText(),
  BRAVE_API_KEY: optionalText(),
  TYPESAFE_API_KEY: optionalText(),
  DATABASE_PATH: z.string().min(1).default('./data/artemis.db'),
  WEB_ROOT: webRootVariable(resolve(import.meta.dirname, '../../web/dist')),
  MIGRATIONS_FOLDER: z
    .string()
    .min(1)
    .default(resolve(import.meta.dirname, '../drizzle')),
});

export function loadArtemisConfig(environment = process.env) {
  const variables = parseEnvironment(ArtemisEnvironmentSchema, environment);
  return {
    port: variables.PORT,
    publicUrl: variables.PUBLIC_URL,
    coreUrl: variables.CORE_URL,
    coreInternalUrl: variables.CORE_INTERNAL_URL,
    /** The services Artemis starts with, when none is set yet. */
    serviceSeeds: {
      anthropic: keySeed(variables.ANTHROPIC_API_KEY),
      hindsight: variables.HINDSIGHT_URL
        ? { url: variables.HINDSIGHT_URL, key: variables.HINDSIGHT_API_KEY }
        : undefined,
      e2b: variables.E2B_API_KEY
        ? {
            key: variables.E2B_API_KEY,
            url: variables.E2B_API_URL,
            sandboxUrl: variables.E2B_SANDBOX_URL,
          }
        : undefined,
      exa: keySeed(variables.EXA_API_KEY),
      brave: keySeed(variables.BRAVE_API_KEY),
      typesafe: keySeed(variables.TYPESAFE_API_KEY),
    } satisfies ServiceSeeds,
    databasePath: variables.DATABASE_PATH,
    webRoot: variables.WEB_ROOT,
    migrationsFolder: variables.MIGRATIONS_FOLDER,
  };
}

export type ArtemisConfig = ReturnType<typeof loadArtemisConfig>;
