import { z } from 'zod';

/*
 * Skills: folders of the account's sandbox (`SKILLS_FOLDER`) with a `SKILL.md` at their root. The
 * assistant is told their names and descriptions, reads one when it needs it, and may write its
 * own; a `.disabled` file in a skill's folder turns it off.
 */

/** The most skills of an account looked at. */
export const MAX_SKILLS = 64;

/** The file that makes a folder a skill: its front matter names and describes it. */
export const SKILL_FILE = 'SKILL.md';

/** The file that turns a skill off, beside its `SKILL.md`. */
export const SKILL_DISABLED_FILE = '.disabled';

/** The largest skill package, its files unpacked. */
export const MAX_SKILL_BYTES = 30 * 1024 * 1024;

/** The longest name of a skill: lowercase letters, digits and hyphens. */
export const MAX_SKILL_NAME_LENGTH = 64;

/** The longest description of a skill: what it does, and when Melious uses it. */
export const MAX_SKILL_DESCRIPTION_LENGTH = 1024;

/** One skill of an account, named and described by its `SKILL.md`. */
export const SkillSchema = z.object({
  /** The name of its folder. */
  id: z.string(),
  /** Its name, its folder's: `meeting-notes`. */
  name: z.string(),
  description: z.string(),
  /** Turned on: the assistant is told of it. */
  enabled: z.boolean(),
  updatedAt: z.iso.datetime(),
});

export type Skill = z.infer<typeof SkillSchema>;

export const SkillUpdateSchema = z.object({ enabled: z.boolean() });

export type SkillUpdate = z.infer<typeof SkillUpdateSchema>;
