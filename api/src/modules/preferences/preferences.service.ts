import {
  DEFAULT_CHAT_MODEL,
  type Preferences,
  type PreferencesInputSchema,
} from '@ismou-workspace/artemis-contracts';
import type { z } from 'zod';
import type { AccountPreferenceRepository } from './account-preference.repository';

/** How Artemis behaves for an account that changed nothing. */
export const DEFAULT_PREFERENCES: Preferences = {
  instructions: '',
  memory: true,
  model: DEFAULT_CHAT_MODEL,
};

export interface PreferencesServiceOptions {
  preferences: AccountPreferenceRepository;
}

/** How each account likes Artemis: its instructions, its memory, its model. */
export function createPreferencesService({ preferences }: PreferencesServiceOptions) {
  return {
    get(accountId: string): Preferences {
      return preferences.find(accountId) ?? DEFAULT_PREFERENCES;
    },

    update(accountId: string, input: z.output<typeof PreferencesInputSchema>): Preferences {
      preferences.replace(accountId, input);
      return input;
    },

    forget(accountId: string): void {
      preferences.delete(accountId);
    },
  };
}

export type PreferencesService = ReturnType<typeof createPreferencesService>;
