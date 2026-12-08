import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ARTEMIS_TOPICS, type Project, type ProjectInput } from '../index.ts';
import {
  createProject,
  deleteProject,
  deleteProjectFile,
  fetchProjectFiles,
  fetchProjects,
  updateProject,
  uploadProjectFile,
} from './projects.api.ts';
import type { UploadBody } from './upload-body.ts';
import { conversationQueryKeys } from './use-conversations.ts';

/** The queries of the account's projects: their root is their live topic. */
export const projectQueryKeys = {
  all: [ARTEMIS_TOPICS.projects] as const,
  list: () => [...projectQueryKeys.all, 'list'] as const,
  files: (projectId: string) => [...projectQueryKeys.all, projectId, 'files'] as const,
};

/** The account's projects, by name. */
export function useProjects() {
  return useQuery({
    queryKey: projectQueryKeys.list(),
    queryFn: ({ signal }) => fetchProjects(signal),
  });
}

/** Creates a project, or changes one (`project`). */
export function useSaveProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ project, input }: { project?: Project; input: ProjectInput }) =>
      project ? updateProject(project.id, input) : createProject(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: projectQueryKeys.list() }),
  });
}

/** Deletes a project and its files: its conversations stay, outside any project. */
export function useDeleteProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteProject,
    onSuccess: (_result, projectId) => {
      queryClient.removeQueries({ queryKey: projectQueryKeys.files(projectId) });
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: projectQueryKeys.list() }),
        queryClient.invalidateQueries({ queryKey: conversationQueryKeys.all }),
      ]);
    },
  });
}

/** The files of a project, by name. */
export function useProjectFiles(projectId: string) {
  return useQuery({
    queryKey: projectQueryKeys.files(projectId),
    queryFn: ({ signal }) => fetchProjectFiles(projectId, signal),
  });
}

/** Adds files to a project, one after the other: each in place of its file of the same name. */
export function useUploadProjectFiles(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (files: readonly UploadBody[]) => {
      for (const file of files) await uploadProjectFile(projectId, file);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: projectQueryKeys.files(projectId) }),
  });
}

export function useDeleteProjectFile(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (fileId: string) => deleteProjectFile(projectId, fileId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: projectQueryKeys.files(projectId) }),
  });
}
