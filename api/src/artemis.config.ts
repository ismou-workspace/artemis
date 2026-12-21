import { resolve } from 'node:path';
import {
  appUrlVariable,
  originVariable,
  parseEnvironment,
  portVariable,
  secretKeyVariable,
  webRootVariable,
} from '@ismou-workspace/server-kit';
import { z } from 'zod';
import type { ServiceSeeds } from './modules/settings/service-settings.service';

/** A variable that may be left out, or empty. */
const optionalText = () =>
  z
    .string()
    .optional()
    .transform((value) => value?.trim() || undefined);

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
   * The keys of the outside services, set by administrators in Artemis's settings. When these
   * name one that is not set yet, Artemis starts with it (a deployment configured once).
   */
  MELIOUS_API_KEY: optionalText(),
  MISTRAL_API_KEY: optionalText(),
  BRAVE_API_KEY: optionalText(),
  OPENAI_API_KEY: optionalText(),
  DATABASE_PATH: z.string().min(1).default('./data/artemis.db'),
  /** The key sealing the services' keys in the database; by default, a file beside it. */
  SECRET_KEY: secretKeyVariable(),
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
      melious: variables.MELIOUS_API_KEY,
      mistral: variables.MISTRAL_API_KEY,
      brave: variables.BRAVE_API_KEY,
      openai: variables.OPENAI_API_KEY,
    } satisfies ServiceSeeds,
    databasePath: variables.DATABASE_PATH,
    secretKey: variables.SECRET_KEY,
    webRoot: variables.WEB_ROOT,
    migrationsFolder: variables.MIGRATIONS_FOLDER,
  };
}

export type ArtemisConfig = ReturnType<typeof loadArtemisConfig>;
