import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

/**
 * The keys of the outside services Artemis reaches, as administrators set them: one row per key,
 * in the order Artemis uses them (`position`), up to the service's limit (`SERVICE_KEY_LIMITS`).
 * Keys never leave the server (administrators see their last characters only).
 */
export const serviceKeys = sqliteTable(
  'service_keys',
  {
    /** The key's id: what administrators remove it by. */
    id: text().primaryKey(),
    /** The service the key is for (`Service`, or a legacy name removed during startup). */
    service: text().notNull(),
    /** Its place among the service's keys: the order Artemis tries them in. */
    position: integer().notNull(),
    /** Its key, sealed (`SecretBox`): never in the clear. */
    key: text().notNull(),
    /** Where a self-hosted service (Dormice) is reached; none for the others. */
    url: text(),
    /** Where a regional service's inference is kept (`InferenceRegion`); none: the provider's choice. */
    region: text({ enum: ['eu', 'us'] }),
    /** The administrator who set it (the core's account id), or `environment`. */
    updatedBy: text().notNull(),
    updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [uniqueIndex('service_keys_service_position').on(table.service, table.position)],
);
