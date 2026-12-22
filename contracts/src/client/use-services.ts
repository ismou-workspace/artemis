import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Feature, ModelSelectionInput, Service, ServiceInput } from '../index.ts';
import {
  fetchFeatures,
  fetchModelSettings,
  fetchServices,
  removeService,
  removeServiceKey,
  saveFeature,
  saveModelSelection,
  saveService,
} from './settings.api.ts';
import { CAPABILITIES_QUERY_KEY } from './use-capabilities.ts';

const SERVICES_QUERY_KEY = ['services'] as const;
const MODELS_QUERY_KEY = ['models'] as const;
const FEATURES_QUERY_KEY = ['features'] as const;

/** The outside services Artemis reaches, as administrators see them (a key's end only). */
export function useServices() {
  return useQuery({
    queryKey: SERVICES_QUERY_KEY,
    queryFn: ({ signal }) => fetchServices(signal),
  });
}

/** The models the keys give, and the one chosen: for administrators. */
export function useModelSettings() {
  return useQuery({
    queryKey: MODELS_QUERY_KEY,
    queryFn: ({ signal }) => fetchModelSettings(signal),
  });
}

/** The model new conversations start with, chosen. */
export function useSelectModel() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ModelSelectionInput) => saveModelSelection(input),
    onSuccess: (settings) => queryClient.setQueryData(MODELS_QUERY_KEY, settings),
  });
}

/** Who does each feature, among the services with a key: for administrators. */
export function useFeatures() {
  return useQuery({
    queryKey: FEATURES_QUERY_KEY,
    queryFn: ({ signal }) => fetchFeatures(signal),
  });
}

/** The service doing one feature, chosen. */
export function useSelectFeature() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ feature, provider }: { feature: Feature; provider: Service }) =>
      saveFeature(feature, { provider }),
    onSuccess: (features) => {
      queryClient.setQueryData(FEATURES_QUERY_KEY, features);
      // Dictation's provider changes how people dictate.
      return queryClient.invalidateQueries({ queryKey: CAPABILITIES_QUERY_KEY });
    },
  });
}

/** After a change, the services and what Artemis can do are read again. */
function useRefresh() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: SERVICES_QUERY_KEY }),
      // A key set or removed changes the models offered.
      queryClient.invalidateQueries({ queryKey: MODELS_QUERY_KEY }),
      queryClient.invalidateQueries({ queryKey: FEATURES_QUERY_KEY }),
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

/** One key of a service, removed: the service's keys are read again. */
export function useRemoveServiceKey() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ service, keyId }: { service: Service; keyId: string }) =>
      removeServiceKey(service, keyId),
    onSuccess: refresh,
  });
}
