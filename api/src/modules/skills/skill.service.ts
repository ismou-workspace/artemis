import { MAX_SKILLS, type Skill } from '@ismou-workspace/artemis-contracts';
import { HTTPException } from 'hono/http-exception';
import { type SkillRecord, type SkillRepository, toSkill } from './skill.repository';
import { readSkillPackage } from './skill-package';

const notFound = () => new HTTPException(404, { message: 'Skill not found.' });

export interface SkillInstructions {
  name: string;
  description: string;
  instructions: string;
}

export interface SkillServiceOptions {
  skills: SkillRepository;
}

/** Skills are stored by Artemis and their instructions are included in new conversations. */
export function createSkillService({ skills }: SkillServiceOptions) {
  function getOwned(accountId: string, skillId: string): SkillRecord {
    const record = skills.find(skillId);
    if (!record || record.accountId !== accountId) throw notFound();
    return record;
  }

  return {
    list(accountId: string): Skill[] {
      return skills.listByAccount(accountId).map(toSkill);
    },

    async upload(accountId: string, file: File): Promise<Skill> {
      const skill = await readSkillPackage(file);
      const existing = skills.findByName(accountId, skill.name);
      if (!existing && skills.listByAccount(accountId).length >= MAX_SKILLS) {
        throw new HTTPException(400, {
          message: `An account keeps ${MAX_SKILLS} skills at most: remove one first.`,
        });
      }
      const files = skill.files.map(({ path, content }) => ({
        path,
        content: Buffer.from(content).toString('base64'),
      }));
      const record = existing
        ? skills.update(existing.id, { files, description: skill.description })
        : skills.create({
            accountId,
            files,
            name: skill.name,
            description: skill.description,
          });
      if (!record) throw notFound();
      return toSkill(record);
    },

    setEnabled(accountId: string, skillId: string, enabled: boolean): Skill {
      const record = skills.update(getOwned(accountId, skillId).id, { enabled });
      if (!record) throw notFound();
      return toSkill(record);
    },

    delete(accountId: string, skillId: string): void {
      skills.delete(getOwned(accountId, skillId).id);
    },

    deleteOwnedBy(accountId: string): void {
      for (const record of skills.listByAccount(accountId)) skills.delete(record.id);
    },

    forConversation(accountId: string, personal: boolean): string[] {
      return personal
        ? skills
            .listByAccount(accountId)
            .filter((record) => record.enabled)
            .map((record) => record.id)
        : [];
    },

    usable(skillIds: readonly string[]): SkillInstructions[] {
      const selected = new Set(skillIds);
      return skills
        .findMany(skillIds)
        .filter((record) => selected.has(record.id))
        .map((record) => {
          const instructionsFile = record.files.find((file) =>
            file.path.endsWith('/SKILL.md'),
          );
          const instructions = instructionsFile
            ? Buffer.from(instructionsFile.content, 'base64').toString('utf8')
            : '';
          return {
            name: record.name,
            description: record.description,
            instructions,
          };
        });
    },
  };
}

export type SkillService = ReturnType<typeof createSkillService>;
