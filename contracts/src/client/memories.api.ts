import { fetchJson, fetchNoContent } from '@ismou-workspace/app-client';
import { fillPath } from '@ismou-workspace/contracts';
import { z } from 'zod';
import { ARTEMIS_API_PATHS, MemoryFileContentSchema, MemoryFileSchema } from '../index.ts';

const filePath = (fileId: string) => fillPath(ARTEMIS_API_PATHS.memoryFile, { fileId });

export function fetchMemoryFiles(signal?: AbortSignal) {
  return fetchJson(ARTEMIS_API_PATHS.memoryFiles, z.array(MemoryFileSchema), { signal });
}

export function fetchMemoryFile(fileId: string, signal?: AbortSignal) {
  return fetchJson(filePath(fileId), MemoryFileContentSchema, { signal });
}

export function writeMemoryFile(fileId: string, content: string) {
  return fetchJson(filePath(fileId), MemoryFileSchema, { method: 'PUT', body: { content } });
}

export function forgetMemoryFile(fileId: string) {
  return fetchNoContent(filePath(fileId), { method: 'DELETE' });
}

export function forgetAllMemories() {
  return fetchNoContent(ARTEMIS_API_PATHS.memoryFiles, { method: 'DELETE' });
}
