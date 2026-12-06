import { randomUUID } from 'node:crypto';
import type { ProjectColor } from '@ismou-workspace/artemis-contracts';
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** The projects of every account: conversations of one subject, sharing instructions and files. */
export const projects = sqliteTable(
  'projects',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    /** Account id (OIDC `sub`) of its owner. */
    accountId: text().notNull(),
    name: text().notNull(),
    color: text().$type<ProjectColor>().notNull(),
    /** What the assistant should know or follow in its conversations. */
    instructions: text().notNull(),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [index('projects_account_index').on(table.accountId)],
);
