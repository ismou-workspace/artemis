import { posix } from 'node:path';
import {
  MAX_MEMORY_FILE_LENGTH,
  MEMORY_PERSONA_PATH,
  MEMORY_PROFILE_PATH,
  type MemoryFile,
  type MemoryFileContent,
} from '@ismou-workspace/artemis-contracts';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import type { MemoryFileRecord, MemoryFileRepository } from './memory-file.repository';
import { DEFAULT_PERSONA } from './persona';

/** The folder of the assistant's memory: every path it uses lies there. */
const MEMORY_ROOT = '/memories';

/** The most files the assistant keeps in one account's memory. */
const MAX_MEMORY_FILES = 100;

/** How deep a folder's view goes. */
const VIEW_DEPTH = 2;

const MemoryPathSchema = z.string().min(1).max(500);

/** The commands of Melious's memory tool (`memory_20250818`), as Melious calls them. */
export const MemoryCommandSchema = z.discriminatedUnion('command', [
  z.object({
    command: z.literal('view'),
    path: MemoryPathSchema,
    view_range: z.tuple([z.number().int(), z.number().int()]).optional(),
  }),
  z.object({
    command: z.literal('create'),
    path: MemoryPathSchema,
    file_text: z.string(),
  }),
  z.object({
    command: z.literal('str_replace'),
    path: MemoryPathSchema,
    old_str: z.string().min(1),
    new_str: z.string().optional(),
  }),
  z.object({
    command: z.literal('insert'),
    path: MemoryPathSchema,
    insert_line: z.number().int(),
    insert_text: z.string(),
  }),
  z.object({ command: z.literal('delete'), path: MemoryPathSchema }),
  z.object({
    command: z.literal('rename'),
    old_path: MemoryPathSchema,
    new_path: MemoryPathSchema,
  }),
]);

export type MemoryCommand = z.output<typeof MemoryCommandSchema>;

/** What a command of the memory tool did, as Melious is told it. */
export interface MemoryOutcome {
  text: string;
  isError: boolean;
}

const done = (text: string): MemoryOutcome => ({ text, isError: false });

const refused = (text: string): MemoryOutcome => ({ text, isError: true });

const notFound = () => new HTTPException(404, { message: 'Memory file not found.' });

/** A path of memory, normalized; `undefined` when it lies outside `/memories`. */
function memoryPathOf(path: string): string | undefined {
  if (!path.startsWith('/')) return undefined;
  const normalized = posix.normalize(path).replace(/\/+$/, '');
  return normalized === MEMORY_ROOT || normalized.startsWith(`${MEMORY_ROOT}/`)
    ? normalized
    : undefined;
}

/** A size as `du -h` writes it: `512`, `1.5K`, `2.0M`. */
function humanSize(characters: number): string {
  if (characters < 1024) return String(characters);
  if (characters < 1024 * 1024) return `${(characters / 1024).toFixed(1)}K`;
  return `${(characters / (1024 * 1024)).toFixed(1)}M`;
}

/** Lines of a file numbered as Melious's tools number them: six columns, then a tab. */
function numbered(lines: readonly string[], first: number): string {
  return lines.map((line, index) => `${String(first + index).padStart(6)}\t${line}`).join('\n');
}

function toMemoryFile(record: MemoryFileRecord): MemoryFile {
  return {
    id: record.id,
    path: record.path,
    size: record.content.length,
    updatedAt: record.updatedAt.toISOString(),
  };
}

const tooLong = (path: string) =>
  refused(
    `Error: ${path} would be longer than ${MAX_MEMORY_FILE_LENGTH} characters: keep it shorter.`,
  );

/** What the person's memory holds now, as the system context tells it. */
export interface MemoryState {
  /** The persona (`MEMORY_PERSONA_PATH`), whole: the default one until the account writes its own. */
  persona: string;
  /** The profile (`MEMORY_PROFILE_PATH`), whole; none until Melious writes it. */
  profile: string | undefined;
  /** The paths of the other files, by path. */
  paths: string[];
}

export interface MemoryServiceOptions {
  files: MemoryFileRepository;
}

/**
 * The assistant's memory of each account: files Melious reads and writes with its memory tool, and
 * which the person reads, changes and erases themselves. Memory is always on.
 */
export function createMemoryService({ files }: MemoryServiceOptions) {
  /** The account's files under `folder` (the folder itself a file never is). */
  const filesUnder = (accountId: string, folder: string) =>
    files.listByAccount(accountId).filter((file) => file.path.startsWith(`${folder}/`));

  const isFolder = (accountId: string, path: string) =>
    path === MEMORY_ROOT || filesUnder(accountId, path).length > 0;

  /**
   * The persona is a file of memory from the first touch of the account's memory: the default one,
   * until the account writes its own. Every way in (the tool, the system context, the list) does it.
   */
  const ensurePersona = (accountId: string) => {
    if (!files.findByPath(accountId, MEMORY_PERSONA_PATH)) {
      files.put(accountId, MEMORY_PERSONA_PATH, DEFAULT_PERSONA);
    }
  };

  const missing = (path: string) =>
    refused(`The path ${path} does not exist. Please provide a valid path.`);

  function viewFolder(accountId: string, folder: string): MemoryOutcome {
    const sizes = new Map<string, number>([[folder, 0]]);
    for (const file of filesUnder(accountId, folder)) {
      const names = file.path.slice(folder.length + 1).split('/');
      // Hidden files, and what lies in hidden folders, are left out.
      if (names.some((name) => name.startsWith('.') || name === 'node_modules')) continue;
      sizes.set(folder, (sizes.get(folder) ?? 0) + file.content.length);
      names.slice(0, VIEW_DEPTH).forEach((_, depth) => {
        const path = `${folder}/${names.slice(0, depth + 1).join('/')}`;
        sizes.set(path, (sizes.get(path) ?? 0) + file.content.length);
      });
    }
    const lines = [...sizes.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([path, size]) => `${humanSize(size)}\t${path}`);
    return done(
      `Here're the files and directories up to ${VIEW_DEPTH} levels deep in ${folder}, excluding hidden items and node_modules:\n${lines.join('\n')}`,
    );
  }

  function view(
    accountId: string,
    path: string,
    range: readonly [number, number] | undefined,
  ): MemoryOutcome {
    const file = files.findByPath(accountId, path);
    if (!file) return isFolder(accountId, path) ? viewFolder(accountId, path) : missing(path);
    const lines = file.content.split('\n');
    if (!range)
      return done(`Here's the content of ${path} with line numbers:\n${numbered(lines, 1)}`);
    const [start, end] = range;
    const last = end === -1 ? lines.length : end;
    if (start < 1 || start > lines.length || last < start || last > lines.length) {
      return refused(
        `Error: Invalid \`view_range\` parameter: [${start}, ${end}]. It should be within the lines of the file: [1, ${lines.length}].`,
      );
    }
    return done(
      `Here's the content of ${path} with line numbers:\n${numbered(lines.slice(start - 1, last), start)}`,
    );
  }

  function create(accountId: string, path: string, text: string): MemoryOutcome {
    if (path === MEMORY_ROOT || isFolder(accountId, path)) {
      return refused(`Error: ${path} is a directory: give the path of a file.`);
    }
    if (text.length > MAX_MEMORY_FILE_LENGTH) return tooLong(path);
    const replacing = files.findByPath(accountId, path) !== undefined;
    if (!replacing && files.listByAccount(accountId).length >= MAX_MEMORY_FILES) {
      return refused(
        `Error: memory holds ${MAX_MEMORY_FILES} files already: merge or delete some first.`,
      );
    }
    files.put(accountId, path, text);
    return done(`File created successfully at: ${path}`);
  }

  function replace(accountId: string, path: string, old: string, next: string): MemoryOutcome {
    const file = files.findByPath(accountId, path);
    if (!file) return missing(path);
    const parts = file.content.split(old);
    if (parts.length === 1) {
      return refused(
        `No replacement was performed, old_str \`${old}\` did not appear verbatim in ${path}.`,
      );
    }
    if (parts.length > 2) {
      const lines = parts.slice(0, -1).map(
        (_, index) =>
          parts
            .slice(0, index + 1)
            .join(old)
            .split('\n').length,
      );
      return refused(
        `No replacement was performed. Multiple occurrences of old_str \`${old}\` in lines: ${lines.join(', ')}. Please ensure it is unique.`,
      );
    }
    const content = parts.join(next);
    if (content.length > MAX_MEMORY_FILE_LENGTH) return tooLong(path);
    files.update(file.id, content);
    return done('The memory file has been edited.');
  }

  function insert(accountId: string, path: string, line: number, text: string): MemoryOutcome {
    const file = files.findByPath(accountId, path);
    if (!file) return missing(path);
    const lines = file.content.split('\n');
    if (line < 0 || line > lines.length) {
      return refused(
        `Error: Invalid \`insert_line\` parameter: ${line}. It should be within the range of lines of the file: [0, ${lines.length}].`,
      );
    }
    const content = [...lines.slice(0, line), ...text.split('\n'), ...lines.slice(line)].join('\n');
    if (content.length > MAX_MEMORY_FILE_LENGTH) return tooLong(path);
    files.update(file.id, content);
    return done(`The file ${path} has been edited.`);
  }

  function remove(accountId: string, path: string): MemoryOutcome {
    if (path === MEMORY_ROOT) {
      return refused(`Error: ${MEMORY_ROOT} itself can't be deleted: delete what it holds.`);
    }
    const file = files.findByPath(accountId, path);
    const gone = file ? [file] : filesUnder(accountId, path);
    if (gone.length === 0) return refused(`Error: The path ${path} does not exist`);
    files.deleteMany(gone.map((found) => found.id));
    return done(`Successfully deleted ${path}`);
  }

  function rename(accountId: string, from: string, to: string): MemoryOutcome {
    if (from === MEMORY_ROOT || to === MEMORY_ROOT) {
      return refused(`Error: ${MEMORY_ROOT} itself can't be renamed.`);
    }
    if (to.startsWith(`${from}/`)) {
      return refused(`Error: ${from} can't be moved into itself.`);
    }
    if (files.findByPath(accountId, to) || isFolder(accountId, to)) {
      return refused(`Error: The destination ${to} already exists`);
    }
    const file = files.findByPath(accountId, from);
    const moving = file ? [file] : filesUnder(accountId, from);
    if (moving.length === 0) return refused(`Error: The path ${from} does not exist`);
    files.move(moving.map((found) => ({ id: found.id, path: to + found.path.slice(from.length) })));
    return done(`Successfully renamed ${from} to ${to}`);
  }

  function getOwned(accountId: string, fileId: string): MemoryFileRecord {
    const record = files.find(fileId);
    if (!record || record.accountId !== accountId) throw notFound();
    return record;
  }

  return {
    /** Runs one command of Melious's memory tool on the account's memory. */
    run(accountId: string, command: MemoryCommand): MemoryOutcome {
      const paths =
        command.command === 'rename' ? [command.old_path, command.new_path] : [command.path];
      const [path, other] = paths.map(memoryPathOf);
      const outside = paths.find((given) => memoryPathOf(given) === undefined);
      if (outside !== undefined || !path) {
        return refused(
          `Error: ${outside ?? paths[0]} is not in ${MEMORY_ROOT}: every path of memory is.`,
        );
      }
      ensurePersona(accountId);
      switch (command.command) {
        case 'view':
          return view(accountId, path, command.view_range);
        case 'create':
          return create(accountId, path, command.file_text);
        case 'str_replace':
          return replace(accountId, path, command.old_str, command.new_str ?? '');
        case 'insert':
          return insert(accountId, path, command.insert_line, command.insert_text);
        case 'delete':
          return remove(accountId, path);
        case 'rename':
          return rename(accountId, path, other ?? path);
      }
    },

    /** What the person's memory holds now: its persona and profile, and where the rest lies. */
    current(accountId: string): MemoryState {
      ensurePersona(accountId);
      const all = files.listByAccount(accountId);
      const persona = all.find((file) => file.path === MEMORY_PERSONA_PATH)?.content.trim();
      const reserved = [MEMORY_PERSONA_PATH, MEMORY_PROFILE_PATH];
      return {
        // An empty persona file is no persona: the default one stands.
        persona: persona || DEFAULT_PERSONA,
        profile: all.find((file) => file.path === MEMORY_PROFILE_PATH)?.content,
        paths: all.map((file) => file.path).filter((path) => !reserved.includes(path)),
      };
    },

    /**
     * The account's files of memory, by path. The persona is one of them from the first look at the
     * memory: the default one, until the account writes its own (`current` reads it the same way).
     */
    list(accountId: string): MemoryFile[] {
      ensurePersona(accountId);
      return files.listByAccount(accountId).map(toMemoryFile);
    },

    get(accountId: string, fileId: string): MemoryFileContent {
      const record = getOwned(accountId, fileId);
      return { ...toMemoryFile(record), content: record.content };
    },

    /** A file of memory, rewritten by its owner. */
    write(accountId: string, fileId: string, content: string): MemoryFile {
      const updated = files.update(getOwned(accountId, fileId).id, content);
      if (!updated) throw notFound();
      return toMemoryFile(updated);
    },

    forget(accountId: string, fileId: string): void {
      files.deleteMany([getOwned(accountId, fileId).id]);
    },

    /** Forgets everything about the account (it asked, or it is gone). */
    forgetAll(accountId: string): void {
      files.deleteByAccount(accountId);
    },
  };
}

export type MemoryService = ReturnType<typeof createMemoryService>;
