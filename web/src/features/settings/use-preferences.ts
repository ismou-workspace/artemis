import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchPreferences, savePreferences } from '../../api/preferences.api';

const PREFERENCES_QUERY_KEY = ['preferences'] as const;

/** How the account likes Artemis: its instructions, its memory, its model. */
export function usePreferences() {
  return useQuery({
    queryKey: PREFERENCES_QUERY_KEY,
    queryFn: ({ signal }) => fetchPreferences(signal),
  });
}

export function useSavePreferences() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: savePreferences,
    onSuccess: (preferences) => queryClient.setQueryData(PREFERENCES_QUERY_KEY, preferences),
  });
}
