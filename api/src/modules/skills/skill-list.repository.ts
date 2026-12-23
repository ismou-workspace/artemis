import { eq } from 'drizzle-orm';
import type { ArtemisDatabase } from '../../database/artemis-database';
import { skillLists } from './skill-list.entity';

/** A skill as it is kept in the list: what the assistant is told of it, its path aside. */
export interface ListedSkill {
  name: string;
  description: string;
}

export function createSkillListRepository(database: ArtemisDatabase) {
  return {
    find(accountId: string): ListedSkill[] | undefined {
      return database.select().from(skillLists).where(eq(skillLists.accountId, accountId)).get()
        ?.skills;
    },

    replace(accountId: string, skills: ListedSkill[]): void {
      database
        .insert(skillLists)
        .values({ accountId, skills })
        .onConflictDoUpdate({ target: skillLists.accountId, set: { skills } })
        .run();
    },

    delete(accountId: string): void {
      database.delete(skillLists).where(eq(skillLists.accountId, accountId)).run();
    },
  };
}

export type SkillListRepository = ReturnType<typeof createSkillListRepository>;
