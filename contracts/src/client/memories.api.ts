import { fetchJson, fetchNoContent } from '@ismou-workspace/app-client';
import { fillPath } from '@ismou-workspace/contracts';
import { z } from 'zod';
import { ARTEMIS_API_PATHS, MemoryFileContentSchema, MemoryFileSchema } from '../index.ts';

const filePath = (name: string) => fillPath(ARTEMIS_API_PATHS.memoryFile, { name });

export function fetchMemoryFiles(signal?: AbortSignal) {
  return fetchJson(ARTEMIS_API_PATHS.memoryFiles, z.array(MemoryFileSchema), { signal });
}

export function fetchMemoryFile(name: string, signal?: AbortSignal) {
  return fetchJson(filePath(name), MemoryFileContentSchema, { signal });
}

export function writeMemoryFile(name: string, content: string) {
  return fetchJson(filePath(name), MemoryFileSchema, { method: 'PUT', body: { content } });
}

export function forgetMemoryFile(name: string) {
  return fetchNoContent(filePath(name), { method: 'DELETE' });
}

export function forgetAllMemories() {
  return fetchNoContent(ARTEMIS_API_PATHS.memoryFiles, { method: 'DELETE' });
}
