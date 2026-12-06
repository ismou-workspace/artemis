import {
  ARTEMIS_API_PATHS,
  ProjectFileSchema,
  type ProjectInput,
  ProjectSchema,
} from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { appPath, fetchJson, fetchNoContent, uploadForm } from '@ismou-workspace/web-kit';
import { z } from 'zod';

const withId = (path: string, projectId: string) => fillPath(path, { projectId });

export function fetchProjects(signal?: AbortSignal) {
  return fetchJson(ARTEMIS_API_PATHS.projects, z.array(ProjectSchema), { signal });
}

export function createProject(input: ProjectInput) {
  return fetchJson(ARTEMIS_API_PATHS.projects, ProjectSchema, { method: 'POST', body: input });
}

export function updateProject(projectId: string, input: ProjectInput) {
  return fetchJson(withId(ARTEMIS_API_PATHS.project, projectId), ProjectSchema, {
    method: 'PATCH',
    body: input,
  });
}

export function deleteProject(projectId: string) {
  return fetchNoContent(withId(ARTEMIS_API_PATHS.project, projectId), { method: 'DELETE' });
}

export function fetchProjectFiles(projectId: string, signal?: AbortSignal) {
  return fetchJson(withId(ARTEMIS_API_PATHS.projectFiles, projectId), z.array(ProjectFileSchema), {
    signal,
  });
}

/** Adds a file to the project, in place of its file of the same name. */
export function uploadProjectFile(projectId: string, file: File) {
  const form = new FormData();
  form.set('file', file);
  return uploadForm(withId(ARTEMIS_API_PATHS.projectFiles, projectId), ProjectFileSchema, form);
}

export function deleteProjectFile(projectId: string, fileId: string) {
  return fetchNoContent(fillPath(ARTEMIS_API_PATHS.projectFile, { projectId, fileId }), {
    method: 'DELETE',
  });
}

/** Where a file of a project opens. */
export function projectFileContentUrl(projectId: string, fileId: string) {
  return appPath(fillPath(ARTEMIS_API_PATHS.projectFileContent, { projectId, fileId }));
}
