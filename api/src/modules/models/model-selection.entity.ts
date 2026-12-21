import { sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** The model an administrator chose for each role (`ModelRole`): `ref` is `provider:id`. */
export const modelSelections = sqliteTable('model_selections', {
  role: text().primaryKey(),
  ref: text().notNull(),
});
