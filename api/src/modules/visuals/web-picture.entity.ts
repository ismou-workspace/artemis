import { randomUUID } from 'node:crypto';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * Pictures of the web that answers show, by an id of Artemis's own: browsers never fetch them
 * from their sites, Artemis serves them (`ARTEMIS_API_PATHS.picture`).
 */
export const webPictures = sqliteTable('web_pictures', {
  id: text()
    .primaryKey()
    .$defaultFn(() => randomUUID()),
  url: text().notNull().unique(),
  createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
});
