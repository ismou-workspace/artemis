import type { Skill } from '@ismou-workspace/artemis-contracts';
import { and, asc, eq, inArray } from 'drizzle-orm';
import type { ArtemisDatabase } from '../../database/artemis-database';
import { skills } from './skill.entity';

/** A skill, as stored. */
export interface SkillRecord {
  id: string;
  accountId: string;
  anthropicSkillId: string;
  versionId: string;
  name: string;
  description: string;
  enabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type NewSkill = Pick<
  SkillRecord,
  'accountId' | 'anthropicSkillId' | 'versionId' | 'name' | 'description'
>;

export function toSkill(record: SkillRecord): Skill {
  return {
    id: record.id,
    name: record.name,
    description: record.description,
    enabled: record.enabled,
    updatedAt: record.updatedAt.toISOString(),
  };
}

export function createSkillRepository(database: ArtemisDatabase) {
  return {
    create(skill: NewSkill): SkillRecord {
      const now = new Date();
      return database
        .insert(skills)
        .values({ ...skill, enabled: true, createdAt: now, updatedAt: now })
        .returning()
        .get();
    },

    find(skillId: string): SkillRecord | undefined {
      return database.select().from(skills).where(eq(skills.id, skillId)).get();
    },

    findByName(accountId: string, name: string): SkillRecord | undefined {
      return database
        .select()
        .from(skills)
        .where(and(eq(skills.accountId, accountId), eq(skills.name, name)))
        .get();
    },

    /** The account's skills, by name. */
    listByAccount(accountId: string): SkillRecord[] {
      return database
        .select()
        .from(skills)
        .where(eq(skills.accountId, accountId))
        .orderBy(asc(skills.name))
        .all();
    },

    /** Those of `anthropicSkillIds` Artemis still keeps. */
    existing(anthropicSkillIds: readonly string[]): Set<string> {
      if (anthropicSkillIds.length === 0) return new Set();
      const rows = database
        .select({ id: skills.anthropicSkillId })
        .from(skills)
        .where(inArray(skills.anthropicSkillId, [...anthropicSkillIds]))
        .all();
      return new Set(rows.map((row) => row.id));
    },

    update(
      skillId: string,
      changes: Partial<Pick<SkillRecord, 'versionId' | 'description' | 'enabled'>>,
    ): SkillRecord | undefined {
      return database
        .update(skills)
        .set({ ...changes, updatedAt: new Date() })
        .where(eq(skills.id, skillId))
        .returning()
        .get();
    },

    delete(skillId: string): void {
      database.delete(skills).where(eq(skills.id, skillId)).run();
    },
  };
}

export type SkillRepository = ReturnType<typeof createSkillRepository>;
