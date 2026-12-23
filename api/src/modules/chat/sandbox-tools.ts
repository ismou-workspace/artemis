import {
  SANDBOX_HOME,
  SKILLS_FOLDER,
  sandboxPath,
  TOOL_NAMES,
} from '@ismou-workspace/artemis-contracts';
import { z } from 'zod';
import { MAX_COMMAND_SECONDS } from '../sandbox/dormice.gateway';
import { DEFAULT_COMMAND_SECONDS, type Sandbox } from '../sandbox/sandbox.service';
import { artemisTool, type ChatTool } from './chat-tools';
import { shorten } from './server-tool-results';
import { type ToolHandler, withInput } from './tool-input';
import { failed, succeeded, type ToolOutcome } from './tool-outcome';

/** The most of a command's output given to the model: its start and end. */
const MAX_COMMAND_OUTPUT = 30_000;

/** The most lines `read` gives at once, and the most characters. */
const MAX_READ_LINES = 2_000;
const MAX_READ_CHARACTERS = 50_000;

/** The largest picture `read` shows the model. */
const MAX_SHOWN_IMAGE_BYTES = 5 * 1024 * 1024;

const PathSchema = z
  .string()
  .min(1)
  .max(1_000)
  .describe(`The file’s path, absolute or relative to ${SANDBOX_HOME}.`);

const BashInputSchema = z.object({
  command: z.string().min(1).max(100_000).describe('The command, run with `bash -c`.'),
  timeout: z
    .number()
    .int()
    .min(1)
    .max(MAX_COMMAND_SECONDS)
    .default(DEFAULT_COMMAND_SECONDS)
    .describe('Seconds before it is stopped. Run longer work in the background (`nohup … &`).'),
});

const ReadInputSchema = z.object({
  path: PathSchema,
  offset: z.number().int().min(1).default(1).describe('The first line to read.'),
  limit: z
    .number()
    .int()
    .min(1)
    .max(MAX_READ_LINES)
    .default(MAX_READ_LINES)
    .describe('How many lines to read.'),
});

const WriteInputSchema = z.object({
  path: PathSchema,
  content: z.string().describe('The whole content of the file.'),
});

const EditInputSchema = z.object({
  path: PathSchema,
  old_string: z
    .string()
    .min(1)
    .describe('The exact text to replace: it must be in the file once, unless `replace_all`.'),
  new_string: z.string().describe('What replaces it.'),
  replace_all: z.boolean().default(false).describe('Replace every occurrence.'),
});

/** The tools of the person's computer. */
export function sandboxTools(): ChatTool[] {
  return [
    artemisTool(
      TOOL_NAMES.bash,
      `Runs a shell command on the person’s computer: a Linux sandbox of their own that keeps its files and programs from one conversation to the next, with internet access. Commands start in ${SANDBOX_HOME}.`,
      BashInputSchema,
    ),
    artemisTool(
      TOOL_NAMES.read,
      'Reads a file of the sandbox: text with numbered lines, or a picture (PNG, JPEG, GIF, WebP) shown to you.',
      ReadInputSchema,
    ),
    artemisTool(
      TOOL_NAMES.write,
      'Writes a file of the sandbox, replacing it if it exists. Folders are made as needed.',
      WriteInputSchema,
    ),
    artemisTool(TOOL_NAMES.edit, 'Replaces text in a file of the sandbox.', EditInputSchema),
  ];
}

const PICTURE_SIGNATURES = [
  { type: 'image/png', starts: [0x89, 0x50, 0x4e, 0x47] },
  { type: 'image/jpeg', starts: [0xff, 0xd8, 0xff] },
  { type: 'image/gif', starts: [0x47, 0x49, 0x46, 0x38] },
] as const;

/** The picture type a file's first bytes show, for those models read. */
function pictureType(bytes: Uint8Array) {
  const found = PICTURE_SIGNATURES.find(({ starts }) =>
    starts.every((byte, index) => bytes[index] === byte),
  );
  if (found) return found.type;
  const head = Buffer.from(bytes.subarray(0, 12)).toString('latin1');
  return head.startsWith('RIFF') && head.endsWith('WEBP') ? ('image/webp' as const) : undefined;
}

/** A file's lines from `offset`, numbered, as far as they fit. */
function numbered(text: string, offset: number, limit: number): string {
  if (text === '') return 'The file is empty.';
  const lines = text.replace(/\n$/, '').split('\n');
  if (offset > lines.length) return `The file has ${lines.length} lines.`;
  const shown: string[] = [];
  let size = 0;
  for (let index = offset - 1; index < lines.length && shown.length < limit; index++) {
    const line = `${String(index + 1).padStart(6)}\t${lines[index]}`;
    size += line.length + 1;
    if (size > MAX_READ_CHARACTERS && shown.length > 0) break;
    shown.push(line.slice(0, MAX_READ_CHARACTERS));
  }
  const next = offset + shown.length;
  const left = lines.length - next + 1;
  const note = left > 0 ? `\n(${left} more lines: read on with offset ${next}.)` : '';
  return `${shown.join('\n')}${note}`;
}

export function createSandboxToolHandlers(
  sandbox: Sandbox,
  onSkillsWritten: () => void,
): Readonly<Record<string, ToolHandler>> {
  const wrote = (path: string) => {
    if (sandboxPath(path).startsWith(`${SKILLS_FOLDER}/`)) onSkillsWritten();
  };
  const textOf = async (path: string, signal: AbortSignal) =>
    new TextDecoder().decode(await sandbox.read(path, signal));

  return {
    [TOOL_NAMES.bash]: withInput(BashInputSchema, async ({ command, timeout }, signal) => {
      const { stdout, stderr, exitCode, stdoutTruncated, stderrTruncated } = await sandbox.run(
        command,
        { timeoutSeconds: timeout, signal },
      );
      const output = [
        stdout,
        stderr && `<stderr>\n${stderr.replace(/\n$/, '')}\n</stderr>`,
        (stdoutTruncated || stderrTruncated) && '(The output was cut at 1 MB.)',
      ]
        .filter(Boolean)
        .join('\n');
      const shown = shorten(output, MAX_COMMAND_OUTPUT);
      const content = exitCode === 0 ? shown || '(no output)' : `${shown}\nExit code ${exitCode}`;
      return succeeded(content.trim(), { output: shorten(output) || null, exitCode });
    }),

    [TOOL_NAMES.read]: withInput(
      ReadInputSchema,
      async ({ path, offset, limit }, signal): Promise<ToolOutcome> => {
        const bytes = await sandbox.read(path, signal);
        const type = pictureType(bytes);
        if (type) {
          if (bytes.byteLength > MAX_SHOWN_IMAGE_BYTES) {
            return failed('This picture is over 5 MB: make a smaller copy to look at it.');
          }
          const data = Buffer.from(bytes).toString('base64');
          return {
            ...succeeded(''),
            content: [{ type: 'image', source: { type: 'base64', media_type: type, data } }],
          };
        }
        if (bytes.subarray(0, 8_000).includes(0)) {
          return failed('This is a binary file: use bash to look into it.');
        }
        return succeeded(numbered(new TextDecoder().decode(bytes), offset, limit));
      },
    ),

    [TOOL_NAMES.write]: withInput(WriteInputSchema, async ({ path, content }, signal) => {
      await sandbox.write(path, content, signal);
      wrote(path);
      return succeeded(`Wrote ${path}.`);
    }),

    [TOOL_NAMES.edit]: withInput(EditInputSchema, async (input, signal) => {
      const { path, old_string: from, new_string: to, replace_all: every } = input;
      const parts = (await textOf(path, signal)).split(from);
      const found = parts.length - 1;
      if (found === 0) return failed(`The text to replace is not in ${path}.`);
      if (found > 1 && !every) {
        return failed(
          `The text to replace is ${found} times in ${path}: give more of what surrounds it, or set replace_all.`,
        );
      }
      await sandbox.write(path, parts.join(to), signal);
      wrote(path);
      return succeeded(`Edited ${path} (${found} replaced).`);
    }),
  };
}
