import { SANDBOX_HOME, sandboxPath } from '@ismou-workspace/artemis-contracts';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import { type CommandResult, type DormiceGateway, SandboxError } from './dormice.gateway';

/** How long a command runs when none says. */
export const DEFAULT_COMMAND_SECONDS = 120;

/** An account's computer. Paths are absolute, or relative to its home. */
export interface Sandbox {
  run(
    command: string,
    options?: { timeoutSeconds?: number; signal?: AbortSignal },
  ): Promise<CommandResult>;
  read(path: string, signal?: AbortSignal): Promise<Uint8Array>;
  write(path: string, content: Uint8Array | string, signal?: AbortSignal): Promise<void>;
}

/** Where the files given to the person's computer go (attachments, files of their apps). */
export const UPLOADS_FOLDER = `${SANDBOX_HOME}/uploads`;

/**
 * A file's place in the uploads folder (never a path out of it). `id` keeps two files of one name
 * apart: every conversation shares the folder.
 */
export function uploadPath(name: string, id?: string): string {
  const safe = name.replace(/[/\\\0]/g, '_').replace(/^\.+$/, '_');
  return [UPLOADS_FOLDER, ...(id ? [id.slice(0, 8)] : []), safe].join('/');
}

/** Copies a file to the computer, giving where; `undefined` when it could not be. */
export async function uploadTo(
  sandbox: Sandbox,
  { id, name }: { id: string; name: string },
  content: Uint8Array,
  signal?: AbortSignal,
): Promise<string | undefined> {
  const path = uploadPath(name, id);
  try {
    await sandbox.write(path, content, signal);
    return path;
  } catch (error) {
    if (!(error instanceof SandboxError)) throw error;
    return undefined;
  }
}

/** A text as one word of a shell command. */
export function shellQuote(text: string): string {
  return `'${text.replaceAll("'", "'\\''")}'`;
}

/** The sandbox of each account: one, permanent, named after it. */
const sandboxName = (accountId: string) => `artemis-${accountId}`;

export interface SandboxServiceOptions {
  dormice: DormiceGateway;
  settings: Pick<ServiceSettingsService, 'find' | 'providerFor'>;
}

export function createSandboxService({ dormice, settings }: SandboxServiceOptions) {
  function access() {
    const provider = settings.providerFor('sandbox');
    const credentials = provider === 'dormice' ? settings.find(provider) : undefined;
    return credentials?.url ? { url: credentials.url, token: credentials.key } : undefined;
  }

  return {
    /** Whether an administrator set up sandboxes. */
    available(): boolean {
      return access() !== undefined;
    },

    /**
     * The account's sandbox. It is acquired (created, or woken) before its first use through this
     * handle, so a handle lasts as long as one piece of work.
     */
    of(accountId: string): Sandbox {
      const name = sandboxName(accountId);
      let ready: Promise<void> | undefined;
      const reach = async (signal?: AbortSignal) => {
        const found = access();
        if (!found) {
          throw new SandboxError(
            'There is no sandbox any more: an administrator removed it from the settings.',
          );
        }
        ready ??= dormice.acquire(found, name, signal).catch((error: unknown) => {
          ready = undefined;
          throw error;
        });
        await ready;
        return found;
      };
      return {
        async run(command, { timeoutSeconds = DEFAULT_COMMAND_SECONDS, signal } = {}) {
          return dormice.exec(await reach(signal), name, command, { timeoutSeconds, signal });
        },
        async read(path, signal) {
          return dormice.readFile(await reach(signal), name, sandboxPath(path), signal);
        },
        async write(path, content, signal) {
          const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
          await dormice.writeFile(await reach(signal), name, sandboxPath(path), bytes, signal);
        },
      };
    },

    /** Destroys the account's sandbox (it asked, or it is gone). */
    async destroy(accountId: string): Promise<void> {
      const found = access();
      if (found) await dormice.destroy(found, sandboxName(accountId));
    },
  };
}

export type SandboxService = ReturnType<typeof createSandboxService>;
