import { MEMORY_FOLDER } from '../index.ts';

/** A file of memory as people name it: its path below the memory folder. */
export function memoryFileName(path: string): string {
  return path.startsWith(`${MEMORY_FOLDER}/`) ? path.slice(MEMORY_FOLDER.length + 1) : path;
}
