import { posix } from 'node:path';
import type { ToolResultBlockParam } from '@anthropic-ai/sdk/resources/messages';
import { FILE_LINK_SCHEME, TOOL_NAMES, type ToolResult } from '@ismou-workspace/artemis-contracts';
import { MAX_STORED_FILE_BYTES } from '@ismou-workspace/contracts';
import { CommandExitError, FileType, type Sandbox, TimeoutError } from 'e2b';
import type { z } from 'zod';
import type { ConversationFileService } from '../files/conversation-file.service';
import type { MemoryService } from '../memory/memory.service';
import type { ProjectService } from '../projects/project.service';
import { SANDBOX_HOME, SANDBOX_PROJECT_FOLDER } from '../sandbox/e2b-sandbox.client';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import type { ExaClient } from '../web-search/exa.client';
import {
  DEFAULT_COMMAND_SECONDS,
  isToolName,
  TOOL_INPUT_SCHEMAS,
  type ToolInput,
  type ToolName,
} from './chat-tools';
import { asText, MAX_IMAGE_BYTES } from './conversation-history';
import type { OpenSandbox, SandboxSession } from './sandbox-session';

/** How many search results Claude gets unless it asks for another number. */
const DEFAULT_SEARCH_RESULTS = 5;

/** The most of a command's output (or a file's text) Claude is given, per stream. */
const MAX_OUTPUT_FOR_CLAUDE = 20_000;

/** The most of an output people see in the answer. */
const MAX_OUTPUT_SHOWN = 8_000;

/** The largest file of the sandbox Claude reads. */
const MAX_READ_BYTES = 10 * 1024 * 1024;

const IMAGE_TYPES_BY_EXTENSION: Readonly<
  Record<string, 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp'>
> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
};

/** The types of files shared from the sandbox, by extension; others are bytes of no type. */
const SHARED_TYPES_BY_EXTENSION: Readonly<Record<string, string>> = {
  ...IMAGE_TYPES_BY_EXTENSION,
  pdf: 'application/pdf',
  svg: 'image/svg+xml',
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  json: 'application/json',
  html: 'text/html',
  xml: 'application/xml',
  zip: 'application/zip',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  mp4: 'video/mp4',
};

/** What came of a tool: what Claude is given back, and what people see. */
export interface ToolOutcome {
  content: ToolResultBlockParam['content'];
  isError: boolean;
  output: ToolResult;
}

const NO_RESULT: ToolResult = {
  output: null,
  exitCode: null,
  sources: [],
  file: null,
  error: null,
};

function succeeded(content: ToolOutcome['content'], output: Partial<ToolResult> = {}): ToolOutcome {
  return { content, isError: false, output: { ...NO_RESULT, ...output } };
}

function failed(error: string): ToolOutcome {
  return { content: error, isError: true, output: { ...NO_RESULT, error } };
}

/** The start and the end of a long text, the middle left out. */
export function shorten(text: string, limit: number): string {
  if (text.length <= limit) return text;
  const half = Math.floor(limit / 2);
  return `${text.slice(0, half)}\n… (${text.length - limit} characters left out) …\n${text.slice(-half)}`;
}

function extensionOf(path: string): string {
  return posix.extname(path).slice(1).toLowerCase();
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** A tool of a service administrators haven't set. */
function notSetUp(feature: string): ToolOutcome {
  return failed(
    `${feature} is not set up in Artemis: an administrator can set it up in its settings.`,
  );
}

type ToolHandler = (input: unknown, signal: AbortSignal) => Promise<ToolOutcome>;

/** A tool that runs once its input is checked: an invalid one is an error for Claude to fix. */
function withInput<Schema extends z.ZodType>(
  schema: Schema,
  handle: (input: z.output<Schema>, signal: AbortSignal) => Promise<ToolOutcome>,
): ToolHandler {
  return async (input, signal) => {
    const parsed = schema.safeParse(input);
    if (parsed.success) return handle(parsed.data, signal);
    const issues = parsed.error.issues.map(
      (issue) => `${issue.path.join('.') || 'input'}: ${issue.message}`,
    );
    return failed(`Invalid input: ${issues.join('; ')}`);
  };
}

export interface ToolRunnerOptions {
  settings: Pick<ServiceSettingsService, 'find'>;
  exa: ExaClient;
  files: Pick<ConversationFileService, 'share'>;
  memory: Pick<MemoryService, 'enabledFor' | 'search' | 'ask'>;
  projects: Pick<ProjectService, 'save'>;
  /** The conversation's project, if it is in one. */
  project: { id: string; name: string } | undefined;
  /** The conversation's sandbox for this turn. */
  sandbox: SandboxSession;
  accountId: string;
  conversationId: string;
}

/** Runs the tools Claude calls during one turn, each input checked first. */
export function createToolRunner({
  settings,
  exa,
  files,
  memory,
  projects,
  project,
  sandbox: session,
  accountId,
  conversationId,
}: ToolRunnerOptions) {
  let renewalTold = false;
  let remember = false;

  /** Memory off: not set up, or not wanted. */
  const memoryOff = () =>
    failed(
      'Memory is off: it is not set up in Artemis, or the person turned it off in their settings.',
    );

  /** The sandbox, and a word for Claude when it is a new one, the first time only. */
  async function openSandbox(): Promise<{ sandbox: Sandbox; note: string } | undefined> {
    const opened: OpenSandbox | undefined = await session.get();
    if (!opened) return undefined;
    const tell = opened.renewed && !renewalTold;
    renewalTold ||= opened.renewed;
    return {
      sandbox: opened.sandbox,
      note: tell
        ? 'Note: the earlier sandbox expired, this one is new: files made before are gone (attachments are back in /home/user/uploads).\n\n'
        : '',
    };
  }

  const resolvePath = (path: string) => posix.resolve(SANDBOX_HOME, path);

  async function webSearch(input: ToolInput<'web_search'>, signal: AbortSignal) {
    const key = settings.find('exa')?.key;
    if (!key) return notSetUp('Web search');
    const pages = await exa.search(key, input.query, input.count ?? DEFAULT_SEARCH_RESULTS, signal);
    const text = pages
      .map((page, index) =>
        [
          `${index + 1}. ${page.title ?? page.url}`,
          `URL: ${page.url}`,
          page.publishedDate ? `Published: ${page.publishedDate}` : '',
          ...page.highlights.map((highlight) => `> ${highlight}`),
        ]
          .filter(Boolean)
          .join('\n'),
      )
      .join('\n\n');
    return succeeded(text || 'No page found.', {
      sources: pages.map((page) => ({ title: page.title, url: page.url })),
    });
  }

  async function webFetch(input: ToolInput<'web_fetch'>, signal: AbortSignal) {
    const key = settings.find('exa')?.key;
    if (!key) return notSetUp('Reading the web');
    const page = await exa.read(key, input.url, signal);
    if (!page?.text) return failed(`The page could not be read: ${input.url}`);
    return succeeded(`${page.title ?? page.url}\nURL: ${page.url}\n\n${page.text}`, {
      sources: [{ title: page.title, url: page.url }],
    });
  }

  async function runCommand(input: ToolInput<'run_command'>) {
    const opened = await openSandbox();
    if (!opened) return notSetUp('The sandbox');
    const seconds = input.timeout_seconds ?? DEFAULT_COMMAND_SECONDS;
    let result: { exitCode: number; stdout: string; stderr: string };
    try {
      result = await opened.sandbox.commands.run(input.command, {
        cwd: SANDBOX_HOME,
        timeoutMs: seconds * 1000,
      });
    } catch (error) {
      if (error instanceof CommandExitError) result = error;
      else if (error instanceof TimeoutError) {
        return failed(`The command ran longer than ${seconds} seconds and was stopped.`);
      } else throw error;
    }
    const streams = [
      result.stdout && `<stdout>\n${shorten(result.stdout, MAX_OUTPUT_FOR_CLAUDE)}\n</stdout>`,
      result.stderr && `<stderr>\n${shorten(result.stderr, MAX_OUTPUT_FOR_CLAUDE)}\n</stderr>`,
    ].filter(Boolean);
    const shown = [result.stdout, result.stderr].filter(Boolean).join('\n');
    return succeeded(`${opened.note}Exit code: ${result.exitCode}\n${streams.join('\n')}`, {
      exitCode: result.exitCode,
      output: shown ? shorten(shown, MAX_OUTPUT_SHOWN) : null,
    });
  }

  async function readFile(input: ToolInput<'read_file'>) {
    const opened = await openSandbox();
    if (!opened) return notSetUp('The sandbox');
    const path = resolvePath(input.path);
    const info = await opened.sandbox.files.getInfo(path);
    if (info.type !== FileType.FILE) return failed(`${path} is not a file.`);
    if (info.size > MAX_READ_BYTES) {
      return failed(`${path} is ${info.size} bytes: too large to read whole, use run_command.`);
    }
    const bytes = await opened.sandbox.files.read(path, { format: 'bytes' });
    const imageType = IMAGE_TYPES_BY_EXTENSION[extensionOf(path)];
    if (imageType && bytes.byteLength <= MAX_IMAGE_BYTES) {
      return succeeded([
        { type: 'text', text: `${opened.note}${path}:` },
        {
          type: 'image',
          source: {
            type: 'base64',
            media_type: imageType,
            data: Buffer.from(bytes).toString('base64'),
          },
        },
      ]);
    }
    const text = asText(bytes);
    if (text === undefined) {
      return failed(
        `${path} is a binary file of ${bytes.byteLength} bytes: inspect it with run_command.`,
      );
    }
    return succeeded(`${opened.note}${shorten(text, MAX_OUTPUT_FOR_CLAUDE)}`, {
      output: shorten(text, MAX_OUTPUT_SHOWN),
    });
  }

  async function writeFile(input: ToolInput<'write_file'>) {
    const opened = await openSandbox();
    if (!opened) return notSetUp('The sandbox');
    const path = resolvePath(input.path);
    await opened.sandbox.files.write(path, input.content);
    return succeeded(`${opened.note}Wrote ${Buffer.byteLength(input.content)} bytes to ${path}.`);
  }

  async function editFile(input: ToolInput<'edit_file'>) {
    const opened = await openSandbox();
    if (!opened) return notSetUp('The sandbox');
    const path = resolvePath(input.path);
    const info = await opened.sandbox.files.getInfo(path);
    if (info.type !== FileType.FILE) return failed(`${path} is not a file.`);
    if (info.size > MAX_READ_BYTES) {
      return failed(`${path} is ${info.size} bytes: too large to edit, use run_command.`);
    }
    const text = asText(await opened.sandbox.files.read(path, { format: 'bytes' }));
    if (text === undefined) return failed(`${path} is a binary file: it can't be edited as text.`);
    const occurrences = text.split(input.old_text).length - 1;
    if (occurrences === 0) return failed(`old_text is not in ${path}: read the file again.`);
    if (occurrences > 1) {
      return failed(
        `old_text occurs ${occurrences} times in ${path}: give more of the text around it.`,
      );
    }
    // A function, so `$` in the new text is never read as a replacement pattern.
    await opened.sandbox.files.write(
      path,
      text.replace(input.old_text, () => input.new_text),
    );
    return succeeded(`${opened.note}Edited ${path}.`);
  }

  async function shareFile(input: ToolInput<'share_file'>) {
    const opened = await openSandbox();
    if (!opened) return notSetUp('The sandbox');
    const path = resolvePath(input.path);
    const info = await opened.sandbox.files.getInfo(path);
    if (info.type !== FileType.FILE) return failed(`${path} is not a file.`);
    if (info.size > MAX_STORED_FILE_BYTES) {
      return failed(
        `${path} is larger than ${MAX_STORED_FILE_BYTES / (1024 * 1024)} MB: it can't be shared.`,
      );
    }
    const name = input.name ?? posix.basename(path);
    const file = await files.share({
      accountId,
      conversationId,
      name,
      contentType: SHARED_TYPES_BY_EXTENSION[extensionOf(name)] ?? 'application/octet-stream',
      content: await opened.sandbox.files.read(path, { format: 'bytes' }),
    });
    const link = `${FILE_LINK_SCHEME}${file.id}`;
    const shown = file.contentType.startsWith('image/')
      ? `show it as ![${file.name}](${link}), or link it as [${file.name}](${link})`
      : `link it as [${file.name}](${link})`;
    return succeeded(`${opened.note}Shared “${file.name}” with id ${file.id}: ${shown}.`, {
      file,
    });
  }

  async function saveToProject(input: ToolInput<'save_to_project'>) {
    if (!project) return failed('This conversation is not in a project.');
    const opened = await openSandbox();
    if (!opened) return notSetUp('The sandbox');
    const path = resolvePath(input.path);
    const info = await opened.sandbox.files.getInfo(path);
    if (info.type !== FileType.FILE) return failed(`${path} is not a file.`);
    if (info.size > MAX_STORED_FILE_BYTES) {
      return failed(`${path} is ${info.size} bytes: a project keeps files up to 50 MB.`);
    }
    const name = input.name ?? posix.basename(path);
    const content = await opened.sandbox.files.read(path, { format: 'bytes' });
    const saved = await projects.save(project.id, {
      name,
      contentType: SHARED_TYPES_BY_EXTENSION[extensionOf(name)] ?? 'application/octet-stream',
      content,
    });
    // The project's folder of this sandbox stays as the project is.
    const copy = posix.join(SANDBOX_PROJECT_FOLDER, saved.name);
    if (copy !== path) await opened.sandbox.files.write(copy, content);
    return succeeded(
      `${opened.note}Saved “${saved.name}” to the project “${project.name}”: its conversations find it at ${copy}.`,
    );
  }

  async function searchMemory(input: ToolInput<'search_memory'>) {
    if (!memory.enabledFor(accountId)) return memoryOff();
    const found = await memory.search(accountId, input.query);
    const text = found.map((fact) => `- ${fact}`).join('\n') || 'Nothing found in memory.';
    return succeeded(text, { output: text });
  }

  async function askMemory(input: ToolInput<'ask_memory'>) {
    if (!memory.enabledFor(accountId)) return memoryOff();
    const answer = (await memory.ask(accountId, input.question)) || 'Memory holds no answer.';
    return succeeded(answer, { output: answer });
  }

  async function saveMemory() {
    if (!memory.enabledFor(accountId)) return memoryOff();
    remember = true;
    return succeeded(
      'The conversation will be saved to memory at the end of your answer: you can tell the person it is remembered.',
    );
  }

  const handlers: Readonly<Record<ToolName, ToolHandler>> = {
    [TOOL_NAMES.webSearch]: withInput(TOOL_INPUT_SCHEMAS.web_search, webSearch),
    [TOOL_NAMES.webFetch]: withInput(TOOL_INPUT_SCHEMAS.web_fetch, webFetch),
    [TOOL_NAMES.runCommand]: withInput(TOOL_INPUT_SCHEMAS.run_command, runCommand),
    [TOOL_NAMES.readFile]: withInput(TOOL_INPUT_SCHEMAS.read_file, readFile),
    [TOOL_NAMES.writeFile]: withInput(TOOL_INPUT_SCHEMAS.write_file, writeFile),
    [TOOL_NAMES.editFile]: withInput(TOOL_INPUT_SCHEMAS.edit_file, editFile),
    [TOOL_NAMES.shareFile]: withInput(TOOL_INPUT_SCHEMAS.share_file, shareFile),
    [TOOL_NAMES.searchMemory]: withInput(TOOL_INPUT_SCHEMAS.search_memory, searchMemory),
    [TOOL_NAMES.askMemory]: withInput(TOOL_INPUT_SCHEMAS.ask_memory, askMemory),
    [TOOL_NAMES.saveMemory]: withInput(TOOL_INPUT_SCHEMAS.save_memory, saveMemory),
    [TOOL_NAMES.saveToProject]: withInput(TOOL_INPUT_SCHEMAS.save_to_project, saveToProject),
  };

  return {
    /** Runs one tool call. A tool that fails tells Claude why: the answer goes on. */
    async run(name: string, input: unknown, signal: AbortSignal): Promise<ToolOutcome> {
      if (!isToolName(name)) return failed(`There is no tool named ${name}.`);
      try {
        return await handlers[name](input, signal);
      } catch (error) {
        if (signal.aborted) throw error;
        return failed(errorMessage(error));
      }
    },

    /** Whether Claude asked, during the turn, to save the conversation to memory now. */
    remembers(): boolean {
      return remember;
    },
  };
}

export type ToolRunner = ReturnType<typeof createToolRunner>;
