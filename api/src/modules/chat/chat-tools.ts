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

/** What a tool call does, shown to people in place of the tool's name. */
const ActivityDescriptionSchema = z
  .string()
  .min(1)
  .max(120)
  .optional()
  .describe(
    'What this does, in a few words of the person’s language, shown to them while it runs (“Converting the table to Excel”).',
  );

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
    description: ActivityDescriptionSchema,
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
    description: ActivityDescriptionSchema,
    path: SandboxPathSchema,
    content: z.string().max(1_000_000).describe('The whole text of the file.'),
  }),
  [TOOL_NAMES.editFile]: z.object({
    description: ActivityDescriptionSchema,
    path: SandboxPathSchema,
    old_text: z
      .string()
      .min(1)
      .max(100_000)
      .describe('The text to replace, as it is in the file: it must occur exactly once.'),
    new_text: z.string().max(100_000).describe('The text to put in its place.'),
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
  [TOOL_NAMES.searchMemory]: z.object({
    query: z
      .string()
      .min(1)
      .max(400)
      .describe('What to look for in your memory of the person, as a short phrase or question.'),
  }),
  [TOOL_NAMES.askMemory]: z.object({
    question: z
      .string()
      .min(1)
      .max(1000)
      .describe('A question about the person, answered from everything you remember of them.'),
  }),
  [TOOL_NAMES.saveMemory]: z.object({}),
  [TOOL_NAMES.saveToProject]: z.object({
    path: SandboxPathSchema,
    name: z
      .string()
      .min(1)
      .max(255)
      .optional()
      .describe('Its name in the project (the file name unless given).'),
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
    'Writes a text file in the sandbox, replacing it if it exists, with its folders. To change part of a file, use edit_file.',
  [TOOL_NAMES.editFile]:
    'Changes part of a text file of the sandbox: replaces old_text, which must occur exactly once in it (give enough of the text around it), by new_text.',
  [TOOL_NAMES.shareFile]: `Gives the person a file of the sandbox, kept with the conversation. Returns its id: link it in your answer as [name](${FILE_LINK_SCHEME}<id>), or show a picture with ![name](${FILE_LINK_SCHEME}<id>).`,
  [TOOL_NAMES.searchMemory]:
    'Searches your long-term memory of the person, more thoroughly than what was recalled with their message: gives the facts found. Use it when the answer depends on something they told you before.',
  [TOOL_NAMES.askMemory]:
    'Asks your long-term memory a question about the person: it answers from everything it holds, including its kept summaries of their profile, close people, plans and preferences. Slower than search_memory: use it for questions that need several memories put together.',
  [TOOL_NAMES.saveToProject]:
    "Saves a file of the sandbox to this conversation's project, in place of the project's file of the same name: the project's other conversations find it in /home/user/project. Only in a conversation of a project.",
  [TOOL_NAMES.saveMemory]:
    'Saves this conversation to your long-term memory at the end of your answer. Use it when the person asks you to remember something now. Do not call it for every message: conversations are saved on their own once the person leaves them.',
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
