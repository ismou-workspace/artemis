import { ARTEMIS_API_PATHS, SkillSchema } from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { fetchJson, fetchNoContent, uploadForm } from '@ismou-workspace/web-kit';
import { z } from 'zod';

const skillPath = (skillId: string) => fillPath(ARTEMIS_API_PATHS.skill, { skillId });

export function fetchSkills(signal?: AbortSignal) {
  return fetchJson(ARTEMIS_API_PATHS.skills, z.array(SkillSchema), { signal });
}

/** Adds a skill (a .zip of its folder, or its SKILL.md), in place of the one of its name. */
export function uploadSkill(file: File) {
  const form = new FormData();
  form.set('file', file);
  return uploadForm(ARTEMIS_API_PATHS.skills, SkillSchema, form);
}

export function setSkillEnabled(skillId: string, enabled: boolean) {
  return fetchJson(skillPath(skillId), SkillSchema, { method: 'PATCH', body: { enabled } });
}

export function deleteSkill(skillId: string) {
  return fetchNoContent(skillPath(skillId), { method: 'DELETE' });
}
