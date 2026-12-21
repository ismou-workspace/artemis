import { eq } from 'drizzle-orm';
import type { ArtemisDatabase } from '../../database/artemis-database';
import { modelSelections } from './model-selection.entity';

/** The models chosen for each role. */
export function createModelSelectionRepository(database: ArtemisDatabase) {
  return {
    find(role: string): string | undefined {
      return database.select().from(modelSelections).where(eq(modelSelections.role, role)).get()
        ?.ref;
    },

    set(role: string, ref: string): void {
      database
        .insert(modelSelections)
        .values({ role, ref })
        .onConflictDoUpdate({ target: modelSelections.role, set: { ref } })
        .run();
    },
  };
}

export type ModelSelectionRepository = ReturnType<typeof createModelSelectionRepository>;
