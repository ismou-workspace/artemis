import type { Tool } from '@anthropic-ai/sdk/resources/messages';
import { FILE_LINK_SCHEME, TOOL_NAMES } from '@ismou-workspace/artemis-contracts';
import { z } from 'zod';

/** The longest a command may run, in seconds. */
export const MAX_COMMAND_SECONDS = 600;

/** How long a command runs unless Claude says otherwise, in seconds. */
export const DEFAULT_COMMAND_SECONDS = 60;

/** The most results one web search gives. */
export const MAX_SEARCH_RESULTS = 10;

const SandboxPathSchema = z
  .string()
  .min(1)
  .max(1000)
  .describe('A path in the sandbox: absolute, or relative to /home/user.');

/** What each tool takes: Claude's input is checked against it before the tool runs. */
export const TOOL_INPUT_SCHEMAS = {
  [TOOL_NAMES.webSearch]: z.object({
    query: z.string().min(1).max(400).describe('What to search for, as you would type it.'),
    count: z
      .number()
      .int()
      .min(1)
      .max(MAX_SEARCH_RESULTS)
      .optional()
      .describe('How many pages to find (5 unless given).'),
  }),
  [TOOL_NAMES.webFetch]: z.object({
    url: z.url({ protocol: /^https?$/ }).describe('The address of the page to read.'),
  }),
  [TOOL_NAMES.runCommand]: z.object({
    command: z.string().min(1).max(10_000).describe('A Bash command, run in /home/user.'),
    timeout_seconds: z
      .number()
      .int()
      .min(1)
      .max(MAX_COMMAND_SECONDS)
      .optional()
      .describe(`How long it may run (${DEFAULT_COMMAND_SECONDS} unless given).`),
  }),
  [TOOL_NAMES.readFile]: z.object({ path: SandboxPathSchema }),
  [TOOL_NAMES.writeFile]: z.object({
    path: SandboxPathSchema,
    content: z.string().max(1_000_000).describe('The whole text of the file.'),
  }),
  [TOOL_NAMES.shareFile]: z.object({
    path: SandboxPathSchema,
    name: z
      .string()
      .min(1)
      .max(255)
      .optional()
      .describe('The name the person sees (the file name unless given).'),
  }),
} as const;

export type ToolName = keyof typeof TOOL_INPUT_SCHEMAS;

export type ToolInput<Name extends ToolName> = z.output<(typeof TOOL_INPUT_SCHEMAS)[Name]>;

export function isToolName(name: string): name is ToolName {
  return Object.hasOwn(TOOL_INPUT_SCHEMAS, name);
}

const TOOL_DESCRIPTIONS: Readonly<Record<ToolName, string>> = {
  [TOOL_NAMES.webSearch]:
    'Searches the web. Gives the pages found, each with its title, address, date and the passages that answer the query best. Read a page whole with web_fetch.',
  [TOOL_NAMES.webFetch]: 'Reads a web page, and gives its text (cut short when very long).',
  [TOOL_NAMES.runCommand]:
    "Runs a Bash command in this conversation's Linux sandbox (Python and Node.js installed, internet access), and gives its exit code and its output (cut short when long). Files stay between messages.",
  [TOOL_NAMES.readFile]:
    'Reads a file of the sandbox: text is given as it is, a picture (PNG, JPEG, GIF, WebP) is shown to you.',
  [TOOL_NAMES.writeFile]:
    'Writes a text file in the sandbox, replacing it if it exists, with its folders.',
  [TOOL_NAMES.shareFile]: `Gives the person a file of the sandbox, kept with the conversation. Returns its id: link it in your answer as [name](${FILE_LINK_SCHEME}<id>).`,
};

/**
 * The tools Claude is given, all run by Artemis. A conversation keeps the ones it started with:
 * Claude's earlier reasoning holds only with the same tools.
 */
export function chatToolDefinitions(): Tool[] {
  return Object.values(TOOL_NAMES).map((name) => {
    const { $schema: _, ...inputSchema } = z.toJSONSchema(TOOL_INPUT_SCHEMAS[name], {
      io: 'input',
    });
    return {
      name,
      description: TOOL_DESCRIPTIONS[name],
      input_schema: { ...inputSchema, type: 'object' },
      // Inputs (a file's text) stream as Claude writes them; each is checked once whole.
      eager_input_streaming: true,
    };
  });
}
