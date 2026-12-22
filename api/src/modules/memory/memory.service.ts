import {
  MAX_MEMORY_FILE_LENGTH,
  MEMORY_FOLDER,
  MEMORY_PERSONA_PATH,
  MEMORY_PROFILE_PATH,
  type MemoryFile,
  type MemoryFileContent,
  sandboxPath,
} from '@ismou-workspace/artemis-contracts';
import type { Logger } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import { SandboxError } from '../sandbox/dormice.gateway';
import { type Sandbox, type SandboxService, shellQuote } from '../sandbox/sandbox.service';
import { DEFAULT_PERSONA } from './persona';

/** The most files of memory looked at. */
const MAX_MEMORY_FILES = 500;

/** What the person's memory holds now, as the system context tells it. */
export interface MemoryState {
  /** The persona (`MEMORY_PERSONA_PATH`), whole: the default one until the account writes its own. */
  persona: string;
  /** The profile (`MEMORY_PROFILE_PATH`); none until the assistant writes it. */
  profile: string | undefined;
  /** The paths of the other files, by path. */
  paths: string[];
}

export interface MemoryServiceOptions {
  sandbox: Pick<SandboxService, 'available' | 'of'>;
  logger: Logger;
}

const notFound = () => new HTTPException(404, { message: 'Memory file not found.' });

/** A file's id, as the API names it: its path. */
const idOf = (path: string) => Buffer.from(path).toString('base64url');

/** The path an id names, when it is a file of memory. */
function pathOf(id: string): string {
  const path = Buffer.from(id, 'base64url').toString();
  if (!path.startsWith(`${MEMORY_FOLDER}/`) || sandboxPath(path) !== path) throw notFound();
  return path;
}

/** A file's text, cut where the memory the assistant is given stops. */
function textOf(bytes: Uint8Array): string {
  const text = new TextDecoder().decode(bytes);
  if (text.length <= MAX_MEMORY_FILE_LENGTH) return text;
  return `${text.slice(0, MAX_MEMORY_FILE_LENGTH)}\n… (cut: this file is too long)`;
}

/** The files of memory, the default persona written first when there is none. */
async function filesOf(sandbox: Sandbox, signal?: AbortSignal): Promise<MemoryFile[]> {
  async function list() {
    const folder = shellQuote(MEMORY_FOLDER);
    const { stdout, stderr, exitCode } = await sandbox.run(
      `mkdir -p ${folder} && find ${folder} -type f -printf '%s\\t%T@\\t%p\\n' | head -n ${MAX_MEMORY_FILES}`,
      { signal },
    );
    if (exitCode !== 0) throw new SandboxError(stderr.trim() || 'The memory could not be read.');
    return stdout
      .split('\n')
      .flatMap((line): MemoryFile[] => {
        const [size, time, ...rest] = line.split('\t');
        const path = rest.join('\t');
        if (!path) return [];
        const updatedAt = new Date(Number(time) * 1000).toISOString();
        return [{ id: idOf(path), path, size: Number(size), updatedAt }];
      })
      .sort((a, b) => a.path.localeCompare(b.path));
  }

  const files = await list();
  if (files.some((file) => file.path === MEMORY_PERSONA_PATH)) return files;
  await sandbox.write(MEMORY_PERSONA_PATH, DEFAULT_PERSONA, signal);
  return list();
}

/**
 * The assistant's memory of each account: the files of one folder of their computer
 * (`MEMORY_FOLDER`), which the assistant reads and writes as any other, and which the person reads,
 * changes and erases themselves. Without computers (Dormice), there is no memory.
 */
export function createMemoryService({ sandbox, logger }: MemoryServiceOptions) {
  /** The account's computer, for the routes: their errors are HTTP ones. */
  async function reaching<Result>(
    accountId: string,
    work: (computer: Sandbox) => Promise<Result>,
  ): Promise<Result> {
    if (!sandbox.available()) {
      throw new HTTPException(503, {
        message: 'Artemis has no memory: an administrator sets up Dormice in its settings.',
      });
    }
    try {
      return await work(sandbox.of(accountId));
    } catch (error) {
      if (!(error instanceof SandboxError)) throw error;
      if (error.status === 404) throw notFound();
      throw new HTTPException(502, { message: error.message });
    }
  }

  async function fileOf(computer: Sandbox, id: string) {
    const path = pathOf(id);
    const file = (await filesOf(computer)).find((found) => found.path === path);
    if (!file) throw notFound();
    return file;
  }

  return {
    /**
     * What the person's memory holds now: `undefined` without computers, `'unavailable'` when
     * theirs does not answer (a message is not refused for it).
     */
    async current(
      accountId: string,
      signal?: AbortSignal,
    ): Promise<MemoryState | 'unavailable' | undefined> {
      if (!sandbox.available()) return undefined;
      const computer = sandbox.of(accountId);
      try {
        const paths = (await filesOf(computer, signal)).map((file) => file.path);
        const read = async (path: string) =>
          paths.includes(path) ? textOf(await computer.read(path, signal)) : undefined;
        const [persona, profile] = await Promise.all([
          read(MEMORY_PERSONA_PATH),
          read(MEMORY_PROFILE_PATH),
        ]);
        const reserved = [MEMORY_PERSONA_PATH, MEMORY_PROFILE_PATH];
        return {
          // An empty persona file is no persona: the default one stands.
          persona: persona?.trim() || DEFAULT_PERSONA,
          profile,
          paths: paths.filter((path) => !reserved.includes(path)),
        };
      } catch (error) {
        if (!(error instanceof SandboxError)) throw error;
        logger.warn({ err: error }, 'The memory could not be read.');
        return 'unavailable';
      }
    },

    /** The account's files of memory, by path. */
    list(accountId: string): Promise<MemoryFile[]> {
      return reaching(accountId, (computer) => filesOf(computer));
    },

    get(accountId: string, fileId: string): Promise<MemoryFileContent> {
      return reaching(accountId, async (computer) => {
        const file = await fileOf(computer, fileId);
        const content = new TextDecoder().decode(await computer.read(file.path));
        return { ...file, content };
      });
    },

    /** A file of memory, rewritten by its owner. */
    write(accountId: string, fileId: string, content: string): Promise<MemoryFile> {
      return reaching(accountId, async (computer) => {
        const file = await fileOf(computer, fileId);
        await computer.write(file.path, content);
        const size = Buffer.byteLength(content);
        return { ...file, size, updatedAt: new Date().toISOString() };
      });
    },

    forget(accountId: string, fileId: string): Promise<void> {
      return reaching(accountId, async (computer) => {
        const { path } = await fileOf(computer, fileId);
        await computer.run(`rm -f -- ${shellQuote(path)}`);
      });
    },

    /** Forgets everything about the account, as it asked. */
    forgetAll(accountId: string): Promise<void> {
      return reaching(accountId, async (computer) => {
        await computer.run(`rm -rf -- ${shellQuote(MEMORY_FOLDER)}`);
      });
    },
  };
}

export type MemoryService = ReturnType<typeof createMemoryService>;
