import { sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * What an administrator chose: the model of each role (`ModelRole`, `ref` being `provider:id`),
 * and the service of each feature (`Feature`, `ref` being its name).
 */
export const modelSelections = sqliteTable('model_selections', {
  role: text().primaryKey(),
  ref: text().notNull(),
});
