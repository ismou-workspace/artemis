import type { Platform } from '@ismou-workspace/app-server';
import {
  ARTEMIS_API_PATHS,
  MAX_ATTACHMENT_BYTES,
  type Project,
  type ProjectFile,
  ProjectInputSchema,
} from '@ismou-workspace/artemis-contracts';
import { limitUploadSize, validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { contentHeaders } from '../files/conversation-file.routes';
import type { ProjectService } from './project.service';

const ProjectParamsSchema = z.object({ projectId: z.string() });

const ProjectFileParamsSchema = ProjectParamsSchema.extend({ fileId: z.string() });

export interface ProjectRoutesOptions {
  projectService: ProjectService;
  requirePermissions: Platform['requirePermissions'];
}

/** The signed-in account's projects, and their files. */
export function createProjectRoutes({ projectService, requirePermissions }: ProjectRoutesOptions) {
  return new Hono()
    .get(ARTEMIS_API_PATHS.projects, requirePermissions(), (context) =>
      context.json(projectService.list(context.get('current').account.id) satisfies Project[]),
    )
    .post(
      ARTEMIS_API_PATHS.projects,
      requirePermissions(),
      validate('json', ProjectInputSchema),
      (context) => {
        const project = projectService.create(
          context.get('current').account.id,
          context.req.valid('json'),
        );
        return context.json(project satisfies Project, 201);
      },
    )
    .patch(
      ARTEMIS_API_PATHS.project,
      requirePermissions(),
      validate('param', ProjectParamsSchema),
      validate('json', ProjectInputSchema),
      (context) => {
        const project = projectService.update(
          context.get('current').account.id,
          context.req.valid('param').projectId,
          context.req.valid('json'),
        );
        return context.json(project satisfies Project);
      },
    )
    .delete(
      ARTEMIS_API_PATHS.project,
      requirePermissions(),
      validate('param', ProjectParamsSchema),
      async (context) => {
        await projectService.delete(
          context.get('current').account.id,
          context.req.valid('param').projectId,
        );
        return context.body(null, 204);
      },
    )
    .get(
      ARTEMIS_API_PATHS.projectFiles,
      requirePermissions(),
      validate('param', ProjectParamsSchema),
      (context) => {
        const found = projectService.listFiles(
          context.get('current').account.id,
          context.req.valid('param').projectId,
        );
        return context.json(found satisfies ProjectFile[]);
      },
    )
    .post(
      ARTEMIS_API_PATHS.projectFiles,
      requirePermissions(),
      validate('param', ProjectParamsSchema),
      limitUploadSize(MAX_ATTACHMENT_BYTES),
      async (context) => {
        const form = await context.req.formData().catch(() => undefined);
        const file = form?.get('file');
        if (!(file instanceof File)) {
          throw new HTTPException(400, { message: 'Expected a form with the file as `file`.' });
        }
        const added = await projectService.upload(
          context.get('current').account.id,
          context.req.valid('param').projectId,
          file,
        );
        return context.json(added satisfies ProjectFile, 201);
      },
    )
    .delete(
      ARTEMIS_API_PATHS.projectFile,
      requirePermissions(),
      validate('param', ProjectFileParamsSchema),
      async (context) => {
        const { projectId, fileId } = context.req.valid('param');
        await projectService.removeFile(context.get('current').account.id, projectId, fileId);
        return context.body(null, 204);
      },
    )
    .get(
      ARTEMIS_API_PATHS.projectFileContent,
      requirePermissions(),
      validate('param', ProjectFileParamsSchema),
      async (context) => {
        const { projectId, fileId } = context.req.valid('param');
        const { file, response } = await projectService.read(
          context.get('current').account.id,
          projectId,
          fileId,
        );
        return new Response(response.body, { headers: contentHeaders(file, response) });
      },
    );
}
