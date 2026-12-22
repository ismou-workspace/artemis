import { SandboxError } from '../sandbox/dormice.gateway';
import { attachmentPath, existingFiles, type Sandbox, uploadTo } from '../sandbox/sandbox.service';

/** A file of the conversation, as it is copied to the computer. */
export interface ComputerFile {
  id: string;
  name: string;
  content: Uint8Array;
}

/**
 * Copies a conversation's files to the person's computer, where they are not yet (attached before
 * it had one, or removed from it since), and gives the ids of those there: a request names their
 * paths. One that could not be copied is left out, and given by its content instead.
 */
export function createComputerFiles(computer: Sandbox) {
  const present = new Set<string>();
  return async function copy(
    files: readonly ComputerFile[],
    signal?: AbortSignal,
  ): Promise<ReadonlySet<string>> {
    const unknown = files.filter((file) => !present.has(file.id));
    if (unknown.length === 0) return present;
    const paths = new Map(unknown.map((file) => [file.id, attachmentPath(file.name, file.id)]));
    let found: Set<string>;
    try {
      found = await existingFiles(computer, [...paths.values()], signal);
    } catch (error) {
      if (!(error instanceof SandboxError)) throw error;
      return present;
    }
    for (const file of unknown) {
      const path = paths.get(file.id) as string;
      if (found.has(path) || (await uploadTo(computer, path, file.content, signal))) {
        present.add(file.id);
      }
    }
    return present;
  };
}

export type CopyToComputer = ReturnType<typeof createComputerFiles>;
