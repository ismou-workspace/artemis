import type { ProjectFile } from '@ismou-workspace/artemis-contracts';
import { and, asc, count, eq } from 'drizzle-orm';
import type { ArtemisDatabase } from '../../database/artemis-database';
import { projectFiles } from './project-file.entity';

/** A file of a project, with where it is stored and whose it is. */
export interface ProjectFileRecord {
  id: string;
  projectId: string;
  accountId: string;
  storedFileId: string;
  name: string;
  contentType: string;
  size: number;
  origin: ProjectFile['origin'];
  updatedAt: Date;
}

export type NewProjectFile = Omit<ProjectFileRecord, 'id' | 'updatedAt'>;

export function toProjectFile(record: ProjectFileRecord): ProjectFile {
  return {
    id: record.id,
    name: record.name,
    contentType: record.contentType,
    size: record.size,
    origin: record.origin,
    updatedAt: record.updatedAt.toISOString(),
  };
}

export function createProjectFileRepository(database: ArtemisDatabase) {
  return {
    /**
     * Keeps a file in its project, in place of the one of the same name; returns the stored
     * content it replaced, to delete on the core.
     */
    put(file: NewProjectFile): { record: ProjectFileRecord; replaced: string | undefined } {
      return database.transaction((transaction) => {
        const before = transaction
          .select()
          .from(projectFiles)
          .where(and(eq(projectFiles.projectId, file.projectId), eq(projectFiles.name, file.name)))
          .get();
        const values = { ...file, updatedAt: new Date() };
        const record = before
          ? transaction
              .update(projectFiles)
              .set(values)
              .where(eq(projectFiles.id, before.id))
              .returning()
              .get()
          : transaction.insert(projectFiles).values(values).returning().get();
        return { record, replaced: before?.storedFileId };
      });
    },

    find(fileId: string): ProjectFileRecord | undefined {
      return database.select().from(projectFiles).where(eq(projectFiles.id, fileId)).get();
    },

    /** The project's files, by name. */
    listByProject(projectId: string): ProjectFileRecord[] {
      return database
        .select()
        .from(projectFiles)
        .where(eq(projectFiles.projectId, projectId))
        .orderBy(asc(projectFiles.name))
        .all();
    },

    countByProject(projectId: string): number {
      return (
        database
          .select({ total: count() })
          .from(projectFiles)
          .where(eq(projectFiles.projectId, projectId))
          .get()?.total ?? 0
      );
    },

    /** Deletes a file, returning its stored content to delete on the core. */
    delete(fileId: string): string | undefined {
      return database
        .delete(projectFiles)
        .where(eq(projectFiles.id, fileId))
        .returning({ storedFileId: projectFiles.storedFileId })
        .get()?.storedFileId;
    },

    /** Deletes the project's files, returning their stored contents to delete on the core. */
    deleteByProject(projectId: string): string[] {
      return database
        .delete(projectFiles)
        .where(eq(projectFiles.projectId, projectId))
        .returning({ storedFileId: projectFiles.storedFileId })
        .all()
        .map((row) => row.storedFileId);
    },
  };
}

export type ProjectFileRepository = ReturnType<typeof createProjectFileRepository>;
