import type { CoreChangesClient, CoreStorageClient } from '@ismou-workspace/app-server';
import {
  ARTEMIS_TOPICS,
  MAX_ATTACHMENT_BYTES,
  MAX_PROJECT_FILES,
  type Project,
  type ProjectFile,
  type ProjectInput,
} from '@ismou-workspace/artemis-contracts';
import { MAX_STORED_FILE_BYTES } from '@ismou-workspace/contracts';
import type { Logger } from '@ismou-workspace/server-kit';
import { uploadTooLarge } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import type { ClaudeFiles } from '../chat/claude-files';
import type { ConversationRepository } from '../conversations/conversation.repository';
import type { DeletedFile } from '../files/conversation-file.repository';
import { fileNameOf } from '../files/conversation-file.service';
import { type ProjectRecord, type ProjectRepository, toProject } from './project.repository';
import {
  type ProjectFileRecord,
  type ProjectFileRepository,
  toProjectFile,
} from './project-file.repository';

const NO_TYPE = 'application/octet-stream';

export const projectNotFound = () => new HTTPException(404, { message: 'Project not found.' });

const fileNotFound = () => new HTTPException(404, { message: 'File not found.' });

export interface ProjectServiceOptions {
  projects: ProjectRepository;
  files: ProjectFileRepository;
  conversations: Pick<ConversationRepository, 'clearProject'>;
  /** Every file's content is a private file of this app on the core storage. */
  storage: Pick<CoreStorageClient, 'upload' | 'read' | 'delete'>;
  claudeFiles: Pick<ClaudeFiles, 'forget'>;
  /** Tells the account's clients its projects changed (fire and forget). */
  changes: Pick<CoreChangesClient, 'topic'>;
  logger: Logger;
}

/**
 * The projects of each account, arranged by their owner only, and their files: added by people,
 * saved by the assistant, each on the core storage (and in Claude's Files API once a
 * conversation of the project was given it).
 */
export function createProjectService({
  projects,
  files,
  conversations,
  storage,
  claudeFiles,
  changes,
  logger,
}: ProjectServiceOptions) {
  const changed = (accountId: string) => void changes.topic(accountId, ARTEMIS_TOPICS.projects);

  /** Deletes deleted files' contents; one that can't be deleted now stays there, logged. */
  async function discard(deleted: readonly DeletedFile[]): Promise<void> {
    const stored = deleted.map((file) => file.storedFileId);
    const [results] = await Promise.all([
      Promise.allSettled(stored.map((id) => storage.delete(id))),
      claudeFiles.forget(deleted.map((file) => file.claudeFileId)),
    ]);
    for (const [index, result] of results.entries()) {
      if (result.status === 'rejected') {
        logger.warn(
          { err: result.reason, storedFileId: stored[index] },
          'A stored file could not be deleted.',
        );
      }
    }
  }

  function getOwned(accountId: string, projectId: string): ProjectRecord {
    const record = projects.find(projectId);
    if (!record || record.accountId !== accountId) throw projectNotFound();
    return record;
  }

  function getOwnedFile(accountId: string, projectId: string, fileId: string) {
    getOwned(accountId, projectId);
    const record = files.find(fileId);
    if (!record || record.projectId !== projectId) throw fileNotFound();
    return record;
  }

  /** Keeps a file in the project, in place of its file of the same name. */
  async function put(
    project: ProjectRecord,
    file: { name: string; contentType: string; content: Blob; origin: ProjectFile['origin'] },
  ): Promise<ProjectFile> {
    const name = fileNameOf(file.name);
    const replacing = files.listByProject(project.id).some((found) => found.name === name);
    if (!replacing && files.countByProject(project.id) >= MAX_PROJECT_FILES) {
      throw new HTTPException(400, {
        message: `A project keeps at most ${MAX_PROJECT_FILES} files: remove one first.`,
      });
    }
    const stored = await storage.upload({ file: file.content, visibility: 'private' });
    const { record, replaced } = files.put({
      projectId: project.id,
      accountId: project.accountId,
      storedFileId: stored.id,
      name,
      contentType: file.contentType || NO_TYPE,
      size: stored.size,
      origin: file.origin,
    });
    changed(project.accountId);
    if (replaced) await discard([replaced]);
    return toProjectFile(record);
  }

  async function remove(project: ProjectRecord): Promise<void> {
    conversations.clearProject(project.id);
    const stored = files.deleteByProject(project.id);
    projects.delete(project.id);
    changed(project.accountId);
    await discard(stored);
  }

  return {
    getOwned,

    /** A project by id, whoever's: for conversations already checked. */
    find(projectId: string): ProjectRecord | undefined {
      return projects.find(projectId);
    },

    list(accountId: string): Project[] {
      return projects.listByAccount(accountId).map(toProject);
    },

    create(accountId: string, input: ProjectInput): Project {
      const project = toProject(projects.create(accountId, normalized(input)));
      changed(accountId);
      return project;
    },

    update(accountId: string, projectId: string, input: ProjectInput): Project {
      const record = getOwned(accountId, projectId);
      const updated = projects.update(record.id, normalized(input));
      if (!updated) throw projectNotFound();
      changed(accountId);
      return toProject(updated);
    },

    /** Deletes the project and its files; its conversations stay, outside any project. */
    async delete(accountId: string, projectId: string): Promise<void> {
      await remove(getOwned(accountId, projectId));
    },

    /** The account is gone: so are its projects. */
    async deleteOwnedBy(accountId: string): Promise<void> {
      for (const record of projects.listByAccount(accountId)) await remove(record);
    },

    listFiles(accountId: string, projectId: string): ProjectFile[] {
      return files.listByProject(getOwned(accountId, projectId).id).map(toProjectFile);
    },

    /** The files of a project, whoever's: for its conversations. */
    filesOf(projectId: string): ProjectFileRecord[] {
      return files.listByProject(projectId);
    },

    /** Records the file's copy in Claude's Files API, once a conversation was given it. */
    setClaudeFileId(fileId: string, claudeFileId: string): void {
      files.setClaudeFileId(fileId, claudeFileId);
    },

    /** A file people add to their project. */
    async upload(accountId: string, projectId: string, file: File): Promise<ProjectFile> {
      if (file.size > MAX_ATTACHMENT_BYTES) throw uploadTooLarge(MAX_ATTACHMENT_BYTES);
      return put(getOwned(accountId, projectId), {
        name: file.name,
        contentType: file.type,
        content: file,
        origin: 'person',
      });
    },

    /** A file the assistant saves to the project of its conversation. */
    async save(
      projectId: string,
      file: { name: string; contentType: string; content: Uint8Array },
    ): Promise<ProjectFile> {
      if (file.content.byteLength > MAX_STORED_FILE_BYTES) {
        throw uploadTooLarge(MAX_STORED_FILE_BYTES);
      }
      const project = projects.find(projectId);
      if (!project) throw projectNotFound();
      return put(project, {
        name: file.name,
        contentType: file.contentType,
        content: new Blob([Buffer.from(file.content)], { type: file.contentType }),
        origin: 'assistant',
      });
    },

    async removeFile(accountId: string, projectId: string, fileId: string): Promise<void> {
      const record = getOwnedFile(accountId, projectId, fileId);
      const stored = files.delete(record.id);
      changed(accountId);
      if (stored) await discard([stored]);
    },

    /** The file and its content, for its owner. */
    async read(accountId: string, projectId: string, fileId: string) {
      const record = getOwnedFile(accountId, projectId, fileId);
      return { file: toProjectFile(record), response: await storage.read(record.storedFileId) };
    },

    async content(record: ProjectFileRecord): Promise<Uint8Array> {
      const response = await storage.read(record.storedFileId);
      return new Uint8Array(await response.arrayBuffer());
    },
  };
}

/** A project's fields as stored: its input, trimmed by its schema already. */
function normalized(input: ProjectInput) {
  return { name: input.name.trim(), color: input.color, instructions: input.instructions.trim() };
}

export type ProjectService = ReturnType<typeof createProjectService>;
