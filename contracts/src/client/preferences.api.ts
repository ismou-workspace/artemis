import { fetchJson } from '@ismou-workspace/app-client';
import { ARTEMIS_API_PATHS, type Preferences, PreferencesSchema } from '../index.ts';

export function fetchPreferences(signal?: AbortSignal) {
  return fetchJson(ARTEMIS_API_PATHS.preferences, PreferencesSchema, { signal });
}

export function savePreferences(input: Preferences) {
  return fetchJson(ARTEMIS_API_PATHS.preferences, PreferencesSchema, {
    method: 'PUT',
    body: input,
  });
}
