import { appUrl, fetchJson, fetchNoContent, uploadForm } from '@ismou-workspace/app-client';
import { fillPath } from '@ismou-workspace/contracts';
import { z } from 'zod';
import {
  ARTEMIS_API_PATHS,
  ProjectFileSchema,
  type ProjectInput,
  ProjectSchema,
} from '../index.ts';
import { appendFile, type UploadBody } from './upload-body.ts';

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
export function uploadProjectFile(projectId: string, file: UploadBody) {
  const form = new FormData();
  appendFile(form, 'file', file);
  return uploadForm(withId(ARTEMIS_API_PATHS.projectFiles, projectId), ProjectFileSchema, form);
}

export function deleteProjectFile(projectId: string, fileId: string) {
  return fetchNoContent(fillPath(ARTEMIS_API_PATHS.projectFile, { projectId, fileId }), {
    method: 'DELETE',
  });
}

/** Where a file of a project opens. */
export function projectFileContentUrl(projectId: string, fileId: string) {
  return appUrl(fillPath(ARTEMIS_API_PATHS.projectFileContent, { projectId, fileId }));
}
