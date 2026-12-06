import type { Project, ProjectColor } from '@ismou-workspace/artemis-contracts';
import { asc, eq } from 'drizzle-orm';
import type { ArtemisDatabase } from '../../database/artemis-database';
import { projects } from './project.entity';

/** A project, as stored. */
export interface ProjectRecord {
  id: string;
  accountId: string;
  name: string;
  color: ProjectColor;
  instructions: string;
  createdAt: Date;
  updatedAt: Date;
}

export type ProjectFields = Pick<ProjectRecord, 'name' | 'color' | 'instructions'>;

export function toProject(record: ProjectRecord): Project {
  return {
    id: record.id,
    name: record.name,
    color: record.color,
    instructions: record.instructions,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export function createProjectRepository(database: ArtemisDatabase) {
  return {
    create(accountId: string, fields: ProjectFields): ProjectRecord {
      const now = new Date();
      return database
        .insert(projects)
        .values({ ...fields, accountId, createdAt: now, updatedAt: now })
        .returning()
        .get();
    },

    find(projectId: string): ProjectRecord | undefined {
      return database.select().from(projects).where(eq(projects.id, projectId)).get();
    },

    /** The account's projects, by name. */
    listByAccount(accountId: string): ProjectRecord[] {
      return database
        .select()
        .from(projects)
        .where(eq(projects.accountId, accountId))
        .orderBy(asc(projects.name))
        .all();
    },

    update(projectId: string, fields: ProjectFields): ProjectRecord | undefined {
      return database
        .update(projects)
        .set({ ...fields, updatedAt: new Date() })
        .where(eq(projects.id, projectId))
        .returning()
        .get();
    },

    delete(projectId: string): void {
      database.delete(projects).where(eq(projects.id, projectId)).run();
    },
  };
}

export type ProjectRepository = ReturnType<typeof createProjectRepository>;
