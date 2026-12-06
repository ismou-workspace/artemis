import {
  ARTEMIS_API_PATHS,
  type PreferencesInput,
  PreferencesSchema,
} from '@ismou-workspace/artemis-contracts';
import { fetchJson } from '@ismou-workspace/web-kit';

export function fetchPreferences(signal?: AbortSignal) {
  return fetchJson(ARTEMIS_API_PATHS.preferences, PreferencesSchema, { signal });
}

export function savePreferences(input: PreferencesInput) {
  return fetchJson(ARTEMIS_API_PATHS.preferences, PreferencesSchema, {
    method: 'PUT',
    body: input,
  });
}
