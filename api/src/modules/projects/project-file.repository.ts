import type { ProjectFile } from '@ismou-workspace/artemis-contracts';
import { and, asc, count, eq } from 'drizzle-orm';
import type { ArtemisDatabase } from '../../database/artemis-database';
import type { DeletedFile } from '../files/conversation-file.repository';
import { projectFiles } from './project-file.entity';

/** A file of a project, with where it is stored and whose it is. */
export interface ProjectFileRecord {
  id: string;
  projectId: string;
  accountId: string;
  storedFileId: string;
  /** Its copy in Claude's Files API, once a conversation of the project was given it. */
  claudeFileId: string | null;
  name: string;
  contentType: string;
  size: number;
  origin: ProjectFile['origin'];
  updatedAt: Date;
}

export type NewProjectFile = Omit<ProjectFileRecord, 'id' | 'claudeFileId' | 'updatedAt'>;

const DELETED_COLUMNS = {
  storedFileId: projectFiles.storedFileId,
  claudeFileId: projectFiles.claudeFileId,
};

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
     * Keeps a file in its project, in place of the one of the same name; returns where the
     * content it replaced lies, to delete it there.
     */
    put(file: NewProjectFile): { record: ProjectFileRecord; replaced: DeletedFile | undefined } {
      return database.transaction((transaction) => {
        const before = transaction
          .select()
          .from(projectFiles)
          .where(and(eq(projectFiles.projectId, file.projectId), eq(projectFiles.name, file.name)))
          .get();
        // New content: Claude is given it again.
        const values = { ...file, claudeFileId: null, updatedAt: new Date() };
        const record = before
          ? transaction
              .update(projectFiles)
              .set(values)
              .where(eq(projectFiles.id, before.id))
              .returning()
              .get()
          : transaction.insert(projectFiles).values(values).returning().get();
        return {
          record,
          replaced: before && {
            storedFileId: before.storedFileId,
            claudeFileId: before.claudeFileId,
          },
        };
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

    /** Records the file's copy in Claude's Files API. */
    setClaudeFileId(fileId: string, claudeFileId: string): void {
      database.update(projectFiles).set({ claudeFileId }).where(eq(projectFiles.id, fileId)).run();
    },

    /** Deletes a file, returning where its content lies, to delete it there. */
    delete(fileId: string): DeletedFile | undefined {
      return database
        .delete(projectFiles)
        .where(eq(projectFiles.id, fileId))
        .returning(DELETED_COLUMNS)
        .get();
    },

    /** Deletes the project's files, returning where their contents lie, to delete them there. */
    deleteByProject(projectId: string): DeletedFile[] {
      return database
        .delete(projectFiles)
        .where(eq(projectFiles.projectId, projectId))
        .returning(DELETED_COLUMNS)
        .all();
    },
  };
}

export type ProjectFileRepository = ReturnType<typeof createProjectFileRepository>;
