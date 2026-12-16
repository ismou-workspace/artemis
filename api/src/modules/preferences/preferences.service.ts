import type { Preferences } from '@ismou-workspace/artemis-contracts';
import type { AccountPreferenceRepository } from './account-preference.repository';

/** How Artemis behaves for an account that changed nothing. */
const DEFAULT_PREFERENCES: Preferences = {
  memory: true,
  developerMode: false,
};

export interface PreferencesServiceOptions {
  preferences: AccountPreferenceRepository;
}

/**
 * How each account likes Artemis. Its memory is always on: only developer mode is the account's
 * to set.
 */
export function createPreferencesService({ preferences }: PreferencesServiceOptions) {
  const get = (accountId: string): Preferences => {
    const stored = preferences.find(accountId);
    return {
      ...DEFAULT_PREFERENCES,
      developerMode: stored?.developerMode ?? DEFAULT_PREFERENCES.developerMode,
    };
  };
  return {
    get,

    update(accountId: string, input: Preferences): Preferences {
      preferences.replace(accountId, input);
      return get(accountId);
    },

    forget(accountId: string): void {
      preferences.delete(accountId);
    },
  };
}

export type PreferencesService = ReturnType<typeof createPreferencesService>;
