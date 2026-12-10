import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * The keys of the outside services Artemis reaches, as administrators set them: one row per
 * service at most. Keys never leave the server (administrators see their last characters only).
 */
export const serviceCredentials = sqliteTable('service_credentials', {
  /** The service key, including legacy names removed during startup. */
  service: text().primaryKey(),
  /** Its key, sealed (`SecretBox`): never in the clear. */
  key: text().notNull(),
  /** The administrator who set it last (the core's account id), or `environment`. */
  updatedBy: text().notNull(),
  updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
});
