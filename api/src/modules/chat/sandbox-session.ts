import { posix } from 'node:path';
import type { Sandbox } from 'e2b';
import type { SandboxService } from '../sandbox/sandbox.service';

/** A file to put in the sandbox, and where. */
export interface SandboxUpload {
  path: string;
  content: () => Promise<Uint8Array>;
}

/** A folder the sandbox holds as it is outside: emptied and written again at each turn. */
export interface SandboxMirror {
  folder: string;
  /** Its files, by name. */
  files: readonly { name: string; content: () => Promise<Uint8Array> }[];
}

/** The sandbox a turn uses, opened when a tool first needs it. */
export interface OpenSandbox {
  sandbox: Sandbox;
  /** The conversation's earlier sandbox was gone: this one is new, its files lost. */
  renewed: boolean;
}

export interface SandboxSessionOptions {
  sandboxes: Pick<SandboxService, 'open'>;
  conversationId: string;
  accountId: string;
  /** The conversation's sandbox when the turn started, if it had one. */
  sandboxId: string | null;
  /** The attachments of the version answered, put in the sandbox when missing. */
  uploads: readonly SandboxUpload[];
  /** The files of the conversation's project, if it is in one. */
  mirror?: SandboxMirror;
  /** Records the conversation's new sandbox. */
  onCreated: (sandboxId: string) => void;
}

/**
 * The conversation's sandbox for one turn: resumed (or made) once, on first use, with the files
 * people attached in it, and its project's files as they are now.
 */
export function createSandboxSession({
  sandboxes,
  conversationId,
  accountId,
  sandboxId,
  uploads,
  mirror,
  onCreated,
}: SandboxSessionOptions) {
  let opening: Promise<OpenSandbox | undefined> | undefined;

  async function open(): Promise<OpenSandbox | undefined> {
    const opened = await sandboxes.open(sandboxId, { app: 'artemis', conversationId, accountId });
    if (!opened) return undefined;
    const { sandbox, created } = opened;
    if (created) onCreated(sandbox.sandboxId);
    for (const upload of uploads) {
      if (created || !(await sandbox.files.exists(upload.path))) {
        await sandbox.files.write(upload.path, await upload.content());
      }
    }
    if (mirror) {
      if (await sandbox.files.exists(mirror.folder)) await sandbox.files.remove(mirror.folder);
      await sandbox.files.makeDir(mirror.folder);
      for (const file of mirror.files) {
        await sandbox.files.write(posix.join(mirror.folder, file.name), await file.content());
      }
    }
    return { sandbox, renewed: created && sandboxId !== null };
  }

  return {
    /** The sandbox; `undefined` while E2B isn't set. A failure to open it is tried again. */
    get(): Promise<OpenSandbox | undefined> {
      opening ??= open().catch((error: unknown) => {
        opening = undefined;
        throw error;
      });
      return opening;
    },
  };
}

export type SandboxSession = ReturnType<typeof createSandboxSession>;
