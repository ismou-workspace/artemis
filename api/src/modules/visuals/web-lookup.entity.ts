import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * What image searches and product lookups found, kept a while: an answer shown again asks
 * again, and Brave Search counts every request.
 */
export const webLookups = sqliteTable('web_lookups', {
  /** What was asked (`images:<count>:<query>`, `product:<name>\n<link>`). */
  key: text().primaryKey(),
  /** What was found (`ImageResult[]`, `ProductLookup`). */
  value: text({ mode: 'json' }).notNull(),
  createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
});
