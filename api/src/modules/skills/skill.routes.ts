import type { Platform } from '@ismou-workspace/app-server';
import {
  ARTEMIS_API_PATHS,
  MAX_SKILL_BYTES,
  type Skill,
  SkillUpdateSchema,
} from '@ismou-workspace/artemis-contracts';
import { limitUploadSize, validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import type { SkillService } from './skill.service';

const SkillParamsSchema = z.object({ skillId: z.string() });

export interface SkillRoutesOptions {
  skillService: SkillService;
  requirePermissions: Platform['requirePermissions'];
}

/** The signed-in account's skills: listed, uploaded, turned on or off, removed. */
export function createSkillRoutes({ skillService, requirePermissions }: SkillRoutesOptions) {
  return new Hono()
    .get(ARTEMIS_API_PATHS.skills, requirePermissions(), async (context) =>
      context.json((await skillService.list(context.get('current').account.id)) satisfies Skill[]),
    )
    .post(
      ARTEMIS_API_PATHS.skills,
      requirePermissions(),
      limitUploadSize(MAX_SKILL_BYTES),
      async (context) => {
        const form = await context.req.formData().catch(() => undefined);
        const file = form?.get('file');
        if (!(file instanceof File)) {
          throw new HTTPException(400, { message: 'Expected a form with the skill as `file`.' });
        }
        const skill = await skillService.upload(context.get('current').account.id, file);
        return context.json(skill satisfies Skill, 201);
      },
    )
    .patch(
      ARTEMIS_API_PATHS.skill,
      requirePermissions(),
      validate('param', SkillParamsSchema),
      validate('json', SkillUpdateSchema),
      async (context) => {
        const skill = await skillService.setEnabled(
          context.get('current').account.id,
          context.req.valid('param').skillId,
          context.req.valid('json').enabled,
        );
        return context.json(skill satisfies Skill);
      },
    )
    .delete(
      ARTEMIS_API_PATHS.skill,
      requirePermissions(),
      validate('param', SkillParamsSchema),
      async (context) => {
        await skillService.delete(
          context.get('current').account.id,
          context.req.valid('param').skillId,
        );
        return context.body(null, 204);
      },
    );
}
