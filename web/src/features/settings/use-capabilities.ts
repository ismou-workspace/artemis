import { useQuery } from '@tanstack/react-query';
import { fetchCapabilities } from '../../api/settings.api';

export const CAPABILITIES_QUERY_KEY = ['capabilities'] as const;

/** What Artemis can do, as administrators set it up. */
export function useCapabilities() {
  return useQuery({
    queryKey: CAPABILITIES_QUERY_KEY,
    queryFn: ({ signal }) => fetchCapabilities(signal),
  });
}
