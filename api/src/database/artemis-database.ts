import { type Database, openDatabase } from '@ismou-workspace/server-kit';
import type { ArtemisConfig } from '../artemis.config';
import * as schema from './schema';

export type ArtemisDatabase = Database<typeof schema>;

/** Opens Artemis's database and applies pending migrations. */
export function openArtemisDatabase(
  config: Pick<ArtemisConfig, 'databasePath' | 'migrationsFolder'>,
) {
  return openDatabase({
    path: config.databasePath,
    schema,
    migrationsFolder: config.migrationsFolder,
  });
}
