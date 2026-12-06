import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * The outside services Artemis reaches, as administrators set them: one row per service at most.
 * Keys never leave the server (administrators see their last characters only).
 */
export const serviceCredentials = sqliteTable('service_credentials', {
  /** The service (`Service`): `anthropic`, `hindsight`, `e2b`, `exa` or `brave`. */
  service: text().primaryKey(),
  /** Where it is reached, for a service with an address of its own (Hindsight). */
  url: text(),
  key: text(),
  /** The administrator who set it last (the core's account id), or `environment`. */
  updatedBy: text().notNull(),
  updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
});
