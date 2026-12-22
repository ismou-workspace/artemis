import { randomUUID } from 'node:crypto';
import { posix } from 'node:path';
import { ATTACHMENTS_FOLDER, sandboxPath } from '@ismou-workspace/artemis-contracts';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import {
  type CommandResult,
  type DormiceAccess,
  type DormiceGateway,
  MAX_SANDBOX_FILE_BYTES,
  SandboxError,
} from './dormice.gateway';

/** How long a command runs when none says. */
export const DEFAULT_COMMAND_SECONDS = 120;

/** The largest file read from the computer, chunk by chunk past what Dormice reads at once. */
export const MAX_TRANSFER_BYTES = 100 * 1024 * 1024;

/** The size of the chunks a larger file crosses in. */
const CHUNK_BYTES = 8 * 1024 * 1024;

/** An account's computer. Paths are absolute, or relative to its home. */
export interface Sandbox {
  run(
    command: string,
    options?: { timeoutSeconds?: number; signal?: AbortSignal },
  ): Promise<CommandResult>;
  /** The file whole, `MAX_TRANSFER_BYTES` at most. */
  read(path: string, signal?: AbortSignal): Promise<Uint8Array>;
  /** Writes the file, of any size, its folders made as needed. */
  write(path: string, content: Uint8Array | string, signal?: AbortSignal): Promise<void>;
}

/** A file's own folder name: never a path out of the folder it is in. */
export function safeName(name: string): string {
  return name.replace(/[/\\\0]/g, '_').replace(/^\.+$/, '_');
}

/** Where a file attached to a conversation is on the person's computer. */
export function attachmentPath(name: string, id: string): string {
  return `${ATTACHMENTS_FOLDER}/${safeName(id)}/${safeName(name)}`;
}

/** Copies a file to the computer; `false` when it could not be. */
export async function uploadTo(
  sandbox: Sandbox,
  path: string,
  content: Uint8Array,
  signal?: AbortSignal,
): Promise<boolean> {
  try {
    await sandbox.write(path, content, signal);
    return true;
  } catch (error) {
    if (!(error instanceof SandboxError)) throw error;
    return false;
  }
}

/** A text as one word of a shell command. */
export function shellQuote(text: string): string {
  return `'${text.replaceAll("'", "'\\''")}'`;
}

/** Runs a command that has to succeed. */
export async function runOrFail(
  sandbox: Pick<Sandbox, 'run'>,
  command: string,
  signal?: AbortSignal,
): Promise<string> {
  const { stdout, stderr, exitCode } = await sandbox.run(command, { signal });
  if (exitCode !== 0) {
    throw new SandboxError(stderr.trim() || `A command failed on the computer (${exitCode}).`);
  }
  return stdout;
}

/** A file found on the computer. */
export interface FoundFile {
  path: string;
  size: number;
  updatedAt: string;
}

/** The files of a listing whose content is read with it. */
export interface ReadWithListing {
  /** Which ones, as `find -path` patterns. */
  paths: readonly string[];
  /** The most bytes read of each. */
  bytes: number;
}

export interface Listing {
  files: FoundFile[];
  /** The contents asked for, by path; one the output had no room for is missing. */
  contents: Map<string, Uint8Array>;
}

/**
 * The files of a folder of the computer (made when missing), by path, `limit` at most, no deeper
 * than `depth` levels under it when given, with the content of those `read` names: one command,
 * whatever their number, as each call to the computer costs.
 */
export async function readFolder(
  sandbox: Sandbox,
  folder: string,
  {
    limit,
    depth,
    read,
    signal,
  }: { limit: number; depth?: number; read?: ReadWithListing; signal?: AbortSignal },
): Promise<Listing> {
  const quoted = shellQuote(folder);
  const levels = depth === undefined ? '' : ` -maxdepth ${depth}`;
  let command = `mkdir -p ${quoted} && find ${quoted}${levels} -type f -printf '%s\\t%T@\\t%p\\n' | head -n ${limit}`;
  if (read) {
    const named = read.paths.map((path) => `-path ${shellQuote(path)}`).join(' -o ');
    const script = `for f; do printf "=\\t%s\\t" "$f"; head -c ${read.bytes} -- "$f" | base64 -w0; echo; done`;
    command += ` && find ${quoted}${levels} -type f \\( ${named} \\) -exec sh -c ${shellQuote(script)} sh {} +`;
  }
  const { stdout, stderr, exitCode, stdoutTruncated } = await sandbox.run(command, { signal });
  if (exitCode !== 0) {
    throw new SandboxError(stderr.trim() || `A command failed on the computer (${exitCode}).`);
  }
  const lines = stdout.split('\n');
  // Cut short, its last line is incomplete.
  if (stdoutTruncated) lines.pop();
  const files: FoundFile[] = [];
  const contents = new Map<string, Uint8Array>();
  for (const line of lines) {
    const [first = '', second = '', ...rest] = line.split('\t');
    if (first === '=') {
      contents.set(second, new Uint8Array(Buffer.from(rest.join('\t'), 'base64')));
      continue;
    }
    const path = rest.join('\t');
    if (!path) continue;
    const updatedAt = new Date(Number(second) * 1000).toISOString();
    files.push({ path, size: Number(first), updatedAt });
  }
  return { files: files.sort((a, b) => a.path.localeCompare(b.path)), contents };
}

/** Which of these paths are files on the computer. */
export async function existingFiles(
  sandbox: Sandbox,
  paths: readonly string[],
  signal?: AbortSignal,
): Promise<Set<string>> {
  if (paths.length === 0) return new Set();
  const list = paths.map(shellQuote).join(' ');
  const stdout = await runOrFail(
    sandbox,
    `for f in ${list}; do [ -f "$f" ] && printf '%s\\n' "$f"; done; true`,
    signal,
  );
  return new Set(stdout.split('\n').filter(Boolean));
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

      const exec = async (
        command: string,
        { timeoutSeconds = DEFAULT_COMMAND_SECONDS, signal }: Parameters<Sandbox['run']>[1] = {},
      ) => {
        const options = { timeoutSeconds, signal };
        // A command wakes a sandbox that exists: it is only acquired, one call more, when a first
        // command finds none.
        const found = access();
        if (!ready && found) {
          try {
            const result = await dormice.exec(found, name, command, options);
            ready ??= Promise.resolve();
            return result;
          } catch (error) {
            if (!(error instanceof SandboxError) || error.status !== 404) throw error;
          }
        }
        return dormice.exec(await reach(signal), name, command, options);
      };

      /** Runs a transfer step, its temporary folder removed whatever happens. */
      async function inTransferFolder<Result>(
        work: (folder: string) => Promise<Result>,
      ): Promise<Result> {
        const folder = `/tmp/artemis-transfer-${randomUUID()}`;
        try {
          return await work(folder);
        } finally {
          // Left behind, it goes with the computer's next restart: the transfer's result stands.
          await exec(`rm -rf -- ${shellQuote(folder)}`).catch(() => undefined);
        }
      }

      const succeed = (command: string, signal?: AbortSignal) =>
        runOrFail({ run: exec }, command, signal);

      /** A file larger than Dormice reads at once: split on the computer, read piece by piece. */
      async function readInChunks(found: DormiceAccess, path: string, signal?: AbortSignal) {
        const size = Number(await succeed(`stat -L -c %s -- ${shellQuote(path)}`, signal));
        if (!(size <= MAX_TRANSFER_BYTES)) {
          throw new SandboxError(
            `The file is over ${MAX_TRANSFER_BYTES / (1024 * 1024)} MB: it can't be read.`,
            413,
          );
        }
        return inTransferFolder(async (folder) => {
          await succeed(
            `mkdir -p ${shellQuote(folder)} && split -b ${CHUNK_BYTES} -d -a 4 -- ${shellQuote(path)} ${shellQuote(`${folder}/part-`)}`,
            signal,
          );
          const content = new Uint8Array(size);
          for (let index = 0, offset = 0; offset < size; index++) {
            const part = `${folder}/part-${String(index).padStart(4, '0')}`;
            const bytes = await dormice.readFile(found, name, part, signal);
            content.set(bytes, offset);
            offset += bytes.byteLength;
          }
          return content;
        });
      }

      const sandbox: Sandbox = {
        run: exec,
        async read(path, signal) {
          const found = await reach(signal);
          const at = sandboxPath(path);
          try {
            return await dormice.readFile(found, name, at, signal);
          } catch (error) {
            if (!(error instanceof SandboxError) || error.status !== 413) throw error;
            return readInChunks(found, at, signal);
          }
        },
        async write(path, content, signal) {
          const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
          const found = await reach(signal);
          const at = sandboxPath(path);
          if (bytes.byteLength <= MAX_SANDBOX_FILE_BYTES) {
            await dormice.writeFile(found, name, at, bytes, signal);
            return;
          }
          await inTransferFolder(async (folder) => {
            for (let index = 0, offset = 0; offset < bytes.byteLength; index++) {
              const part = `${folder}/part-${String(index).padStart(4, '0')}`;
              const chunk = bytes.subarray(offset, offset + CHUNK_BYTES);
              await dormice.writeFile(found, name, part, chunk, signal);
              offset += chunk.byteLength;
            }
            await succeed(
              `mkdir -p ${shellQuote(posix.dirname(at))} && cat -- ${shellQuote(folder)}/part-* > ${shellQuote(at)}`,
              signal,
            );
          });
        },
      };
      return sandbox;
    },

    /** Destroys the account's sandbox (it asked, or it is gone). */
    async destroy(accountId: string): Promise<void> {
      const found = access();
      if (found) await dormice.destroy(found, sandboxName(accountId));
    },
  };
}

export type SandboxService = ReturnType<typeof createSandboxService>;
