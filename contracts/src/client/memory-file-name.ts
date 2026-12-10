/** The folder of Melious's memory: every file of it lies there. */
const MEMORY_FOLDER = '/memories';

/** A file (or folder) of memory as people name it: its path below the memory folder. */
export function memoryFileName(path: string): string {
  return path.startsWith(`${MEMORY_FOLDER}/`) ? path.slice(MEMORY_FOLDER.length + 1) : path;
}

/** Whether a path is the memory folder itself. */
export function isMemoryFolder(path: string): boolean {
  return path.replace(/\/+$/, '') === MEMORY_FOLDER;
}
