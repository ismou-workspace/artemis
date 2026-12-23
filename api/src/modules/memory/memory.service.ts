import type { CoreStorageClient } from '@ismou-workspace/app-server';
import {
  MAX_MEMORY_FILE_LENGTH,
  MAX_MEMORY_FILES,
  MEMORY_PERSONA_FILE,
  MEMORY_PROFILE_FILE,
  type MemoryFile,
  type MemoryFileContent,
  MemoryFileNameSchema,
} from '@ismou-workspace/artemis-contracts';
import type { Logger } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import { createKeyedQueue } from '../shared/keyed-queue';
import type { MemoryFileRecord, MemoryFileRepository } from './memory-file.repository';
import { DEFAULT_PERSONA } from './persona';

/** The files the system context gives whole; the others are named, and read when they help. */
const LOADED_FILES: readonly string[] = [MEMORY_PERSONA_FILE, MEMORY_PROFILE_FILE];

const isLoaded = (name: string) => LOADED_FILES.includes(name);

/** A file of memory as the system context names it. */
export interface MemoryPart {
  name: string;
  revision: number;
  /** Tells a file apart from what was sent before, even one erased and written again. */
  stamp: string;
  /** A file given whole, when it is not the one `known` holds. */
  content?: string;
}

/** What the person's memory holds now: the persona first, then the profile, then by name. */
export interface MemoryState {
  parts: MemoryPart[];
}

export interface MemoryServiceOptions {
  files: MemoryFileRepository;
  /** Every file's content is a private file of this app on the core storage. */
  storage: Pick<CoreStorageClient, 'upload' | 'read' | 'delete'>;
  logger: Logger;
}

const notFound = () => new HTTPException(404, { message: 'Memory file not found.' });

const refused = (message: string) => new HTTPException(400, { message });

const stampOf = (record: MemoryFileRecord) => `${record.revision}:${record.updatedAt.getTime()}`;

const toMemoryFile = (record: MemoryFileRecord): MemoryFile => ({
  name: record.name,
  revision: record.revision,
  size: record.size,
  updatedAt: record.updatedAt.toISOString(),
});

const rank = (name: string) => {
  const at = LOADED_FILES.indexOf(name);
  return at === -1 ? LOADED_FILES.length : at;
};

/**
 * The assistant's memory of each account: named Markdown files, their content on the core storage
 * and their revision in the database. The assistant reads and writes them with its memory tools,
 * the person reads, changes and erases them in the settings. What is done to an account's memory is
 * done one at a time, so two tools writing a file don't undo each other.
 */
export function createMemoryService({ files, storage, logger }: MemoryServiceOptions) {
  const inTurn = createKeyedQueue();

  const contentOf = async ({ storedFileId }: MemoryFileRecord): Promise<string> =>
    storedFileId ? (await storage.read(storedFileId)).text() : '';

  /** Drops a content no file holds any more; one that can't be deleted now stays, logged. */
  async function discard(storedFileId: string | null): Promise<void> {
    if (!storedFileId) return;
    await storage.delete(storedFileId).catch((error: unknown) => {
      logger.warn({ err: error, storedFileId }, 'A stored file could not be deleted.');
    });
  }

  function nameOf(name: string): string {
    const parsed = MemoryFileNameSchema.safeParse(name);
    if (!parsed.success) {
      throw refused(
        `“${name}” is not a name of a memory file: a single name of letters, digits, dots, hyphens and underscores (\`work.md\`).`,
      );
    }
    return parsed.data;
  }

  function fileOf(accountId: string, name: string): MemoryFileRecord {
    const record = files.find(accountId, name.normalize());
    if (!record) throw notFound();
    return record;
  }

  async function save(accountId: string, name: string, content: string): Promise<MemoryFileRecord> {
    if (content.length > MAX_MEMORY_FILE_LENGTH) {
      throw refused(`A memory file holds ${MAX_MEMORY_FILE_LENGTH} characters at most.`);
    }
    const before = files.find(accountId, name);
    if (!before && files.list(accountId).length >= MAX_MEMORY_FILES) {
      throw refused(`The memory holds ${MAX_MEMORY_FILES} files at most: delete one first.`);
    }
    const stored = content
      ? await storage.upload({
          file: new File([content], name, { type: 'text/markdown' }),
          visibility: 'private',
        })
      : undefined;
    const record: MemoryFileRecord = {
      accountId,
      name,
      storedFileId: stored?.id ?? null,
      revision: (before?.revision ?? 0) + 1,
      size: content.length,
      updatedAt: new Date(),
    };
    files.save(record);
    await discard(before?.storedFileId ?? null);
    return record;
  }

  /** The account's files, the default persona written first when there is none. */
  async function seeded(accountId: string): Promise<MemoryFileRecord[]> {
    if (!files.find(accountId, MEMORY_PERSONA_FILE)) {
      await save(accountId, MEMORY_PERSONA_FILE, DEFAULT_PERSONA);
    }
    return files.list(accountId);
  }

  async function erase(record: MemoryFileRecord): Promise<void> {
    files.delete(record.accountId, record.name);
    await discard(record.storedFileId);
  }

  return {
    /**
     * What the person's memory holds now, with the content of the files given whole that `known`
     * (the stamps already sent, by name) does not hold; `'unavailable'` when it can't be read (a
     * message is not refused for it).
     */
    async current(
      accountId: string,
      known: Readonly<Record<string, { stamp: string }>> = {},
    ): Promise<MemoryState | 'unavailable'> {
      try {
        return await inTurn(accountId, async () => {
          const records = await seeded(accountId);
          records.sort((a, b) => rank(a.name) - rank(b.name));
          const parts = records.map(async (record): Promise<MemoryPart> => {
            const { name, revision } = record;
            const part = { name, revision, stamp: stampOf(record) };
            if (!isLoaded(name) || known[name]?.stamp === part.stamp) return part;
            const content = await contentOf(record);
            // An empty persona is no persona: the default one stands.
            const standing = name === MEMORY_PERSONA_FILE && !content.trim();
            return { ...part, content: standing ? DEFAULT_PERSONA : content };
          });
          return { parts: await Promise.all(parts) };
        });
      } catch (error) {
        logger.warn({ err: error }, 'The memory could not be read.');
        return 'unavailable';
      }
    },

    /** The account's files of memory, by name. */
    list(accountId: string): Promise<MemoryFile[]> {
      return inTurn(accountId, async () => (await seeded(accountId)).map(toMemoryFile));
    },

    get(accountId: string, name: string): Promise<MemoryFileContent> {
      return inTurn(accountId, async () => {
        const record = fileOf(accountId, name);
        return { ...toMemoryFile(record), content: await contentOf(record) };
      });
    },

    /** A file of memory written whole, made when there is none. */
    write(accountId: string, name: string, content: string): Promise<MemoryFile> {
      return inTurn(accountId, async () =>
        toMemoryFile(await save(accountId, nameOf(name), content)),
      );
    },

    /** An existing file, rewritten by its owner. */
    rewrite(accountId: string, name: string, content: string): Promise<MemoryFile> {
      return inTurn(accountId, async () => {
        const record = fileOf(accountId, name);
        return toMemoryFile(await save(accountId, record.name, content));
      });
    },

    /** Adds `content` at the end of a file, on a line of its own; the file is made if need be. */
    append(accountId: string, name: string, content: string): Promise<MemoryFile> {
      return inTurn(accountId, async () => {
        const own = nameOf(name);
        const record = files.find(accountId, own);
        const before = record ? await contentOf(record) : '';
        const joint = before && !before.endsWith('\n') ? '\n' : '';
        return toMemoryFile(await save(accountId, own, `${before}${joint}${content}`));
      });
    },

    /** Replaces a text of a file, once unless `every`: replacing by nothing removes it. */
    replace(
      accountId: string,
      name: string,
      from: string,
      to: string,
      every: boolean,
    ): Promise<MemoryFile & { replaced: number }> {
      return inTurn(accountId, async () => {
        const record = fileOf(accountId, name);
        const parts = (await contentOf(record)).split(from);
        const replaced = parts.length - 1;
        if (replaced === 0) throw refused(`The text to replace is not in ${record.name}.`);
        if (replaced > 1 && !every) {
          throw refused(
            `The text to replace is ${replaced} times in ${record.name}: give more of what surrounds it, or set replace_all.`,
          );
        }
        const saved = await save(accountId, record.name, parts.join(to));
        return { ...toMemoryFile(saved), replaced };
      });
    },

    forget(accountId: string, name: string): Promise<void> {
      return inTurn(accountId, () => erase(fileOf(accountId, name)));
    },

    /** Forgets everything about the account, as it asked. */
    forgetAll(accountId: string): Promise<void> {
      return inTurn(accountId, async () => {
        await Promise.all(files.list(accountId).map(erase));
      });
    },
  };
}

export type MemoryService = ReturnType<typeof createMemoryService>;
