import { fetchJson, fetchNoContent } from '@ismou-workspace/app-client';
import { fillPath } from '@ismou-workspace/contracts';
import { z } from 'zod';
import {
  ARTEMIS_API_PATHS,
  CapabilitiesSchema,
  type ModelSelectionInput,
  ModelSettingsSchema,
  type Service,
  type ServiceInput,
  ServiceSettingSchema,
} from '../index.ts';

export function fetchCapabilities(signal?: AbortSignal) {
  return fetchJson(ARTEMIS_API_PATHS.capabilities, CapabilitiesSchema, { signal });
}

export function fetchModelSettings(signal?: AbortSignal) {
  return fetchJson(ARTEMIS_API_PATHS.models, ModelSettingsSchema, { signal });
}

export function saveModelSelection(input: ModelSelectionInput) {
  return fetchJson(ARTEMIS_API_PATHS.models, ModelSettingsSchema, { method: 'PUT', body: input });
}

export function fetchServices(signal?: AbortSignal) {
  return fetchJson(ARTEMIS_API_PATHS.services, z.array(ServiceSettingSchema), { signal });
}

export function saveService(service: Service, input: ServiceInput) {
  return fetchJson(fillPath(ARTEMIS_API_PATHS.service, { service }), ServiceSettingSchema, {
    method: 'PUT',
    body: input,
  });
}

export function removeService(service: Service) {
  return fetchNoContent(fillPath(ARTEMIS_API_PATHS.service, { service }), { method: 'DELETE' });
}

export function removeServiceKey(service: Service, keyId: string) {
  return fetchJson(
    fillPath(ARTEMIS_API_PATHS.serviceKey, { service, keyId }),
    ServiceSettingSchema,
    {
      method: 'DELETE',
    },
  );
}
