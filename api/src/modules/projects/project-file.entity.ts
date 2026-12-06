import { randomUUID } from 'node:crypto';
import type { ProjectFile } from '@ismou-workspace/artemis-contracts';
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

/**
 * The files of projects, each a private file of the core storage: those people add, and those
 * the assistant saves there. A name is taken once in a project.
 */
export const projectFiles = sqliteTable(
  'project_files',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    projectId: text().notNull(),
    /** Account id (OIDC `sub`) of the owner of its project. */
    accountId: text().notNull(),
    /** Its content on the core storage. */
    storedFileId: text().notNull(),
    /**
     * Its copy in Claude's Files API, once a conversation of the project was given it: new
     * content is given again. It goes with the file.
     */
    claudeFileId: text(),
    name: text().notNull(),
    contentType: text().notNull(),
    /** In bytes. */
    size: integer().notNull(),
    origin: text().$type<ProjectFile['origin']>().notNull(),
    updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [
    uniqueIndex('project_files_name_index').on(table.projectId, table.name),
    index('project_files_account_index').on(table.accountId),
  ],
);
