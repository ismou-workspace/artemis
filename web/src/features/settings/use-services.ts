import type { Service, ServiceInput } from '@ismou-workspace/artemis-contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchServices, removeService, saveService } from '../../api/settings.api';
import { CAPABILITIES_QUERY_KEY } from './use-capabilities';

const SERVICES_QUERY_KEY = ['services'] as const;

/** The outside services Artemis reaches, as administrators see them (a key's end only). */
export function useServices() {
  return useQuery({
    queryKey: SERVICES_QUERY_KEY,
    queryFn: ({ signal }) => fetchServices(signal),
  });
}

/** After a change, the services and what Artemis can do are read again. */
function useRefresh() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: SERVICES_QUERY_KEY }),
      queryClient.invalidateQueries({ queryKey: CAPABILITIES_QUERY_KEY }),
    ]);
}

export function useSaveService() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ service, input }: { service: Service; input: ServiceInput }) =>
      saveService(service, input),
    onSuccess: refresh,
  });
}

export function useRemoveService() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: removeService, onSuccess: refresh });
}
