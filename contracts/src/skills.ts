import { z } from 'zod';

/*
 * Skills: folders of instructions, scripts and resources (Claude's Agent Skills, a `SKILL.md`
 * at their root) that Claude loads in its container when a task calls for one.
 */

/** The most skills an account keeps: each conversation is given its skills turned on. */
export const MAX_SKILLS = 16;

/** The largest skill, its files unpacked (what Claude's Skills API takes). */
export const MAX_SKILL_BYTES = 30 * 1024 * 1024;

/** The longest name of a skill: lowercase letters, digits and hyphens. */
export const MAX_SKILL_NAME_LENGTH = 64;

/** The longest description of a skill: what it does, and when Claude uses it. */
export const MAX_SKILL_DESCRIPTION_LENGTH = 1024;

/** One skill of an account, named and described by its `SKILL.md`. */
export const SkillSchema = z.object({
  id: z.string(),
  /** Its name, as its `SKILL.md` gives it: `meeting-notes`. */
  name: z.string(),
  description: z.string(),
  /** Turned on: the account's new conversations are given it. */
  enabled: z.boolean(),
  updatedAt: z.iso.datetime(),
});

export type Skill = z.infer<typeof SkillSchema>;

export const SkillUpdateSchema = z.object({ enabled: z.boolean() });

export type SkillUpdate = z.infer<typeof SkillUpdateSchema>;
