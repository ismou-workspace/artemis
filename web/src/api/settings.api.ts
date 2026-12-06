import {
  ARTEMIS_API_PATHS,
  CapabilitiesSchema,
  type Service,
  type ServiceInput,
  ServiceSettingSchema,
} from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { fetchJson, fetchNoContent } from '@ismou-workspace/web-kit';
import { z } from 'zod';

export function fetchCapabilities(signal?: AbortSignal) {
  return fetchJson(ARTEMIS_API_PATHS.capabilities, CapabilitiesSchema, { signal });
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
