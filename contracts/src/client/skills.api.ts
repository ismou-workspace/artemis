import { fetchJson, fetchNoContent, uploadForm } from '@ismou-workspace/app-client';
import { fillPath } from '@ismou-workspace/contracts';
import { z } from 'zod';
import { ARTEMIS_API_PATHS, SkillSchema } from '../index.ts';
import { appendFile, type UploadBody } from './upload-body.ts';

const skillPath = (skillId: string) => fillPath(ARTEMIS_API_PATHS.skill, { skillId });

export function fetchSkills(signal?: AbortSignal) {
  return fetchJson(ARTEMIS_API_PATHS.skills, z.array(SkillSchema), { signal });
}

/** Adds a skill (a .zip of its folder, or its SKILL.md), in place of the one of its name. */
export function uploadSkill(file: UploadBody) {
  const form = new FormData();
  appendFile(form, 'file', file);
  return uploadForm(ARTEMIS_API_PATHS.skills, SkillSchema, form);
}

export function setSkillEnabled(skillId: string, enabled: boolean) {
  return fetchJson(skillPath(skillId), SkillSchema, { method: 'PATCH', body: { enabled } });
}

export function deleteSkill(skillId: string) {
  return fetchNoContent(skillPath(skillId), { method: 'DELETE' });
}
