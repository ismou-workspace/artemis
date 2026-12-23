import { MAX_MEMORY_FILE_LENGTH, TOOL_NAMES } from '@ismou-workspace/artemis-contracts';
import { z } from 'zod';
import type { MemoryService } from '../memory/memory.service';
import { artemisTool, type ChatTool } from './chat-tools';
import { type ToolHandler, withInput } from './tool-input';
import { succeeded } from './tool-outcome';

const FileSchema = z
  .string()
  .min(1)
  .max(100)
  .describe('The memory file’s name, without a folder (`work.md`).');

const ContentSchema = z.string().max(MAX_MEMORY_FILE_LENGTH);

const FileInputSchema = z.object({ file: FileSchema });

const WriteInputSchema = z.object({
  file: FileSchema,
  content: ContentSchema.describe('The whole content of the file.'),
});

const AppendInputSchema = z.object({
  file: FileSchema,
  content: ContentSchema.min(1).describe('What to add at the end, on a line of its own.'),
});

const ReplaceInputSchema = z.object({
  file: FileSchema,
  old_string: z
    .string()
    .min(1)
    .describe('The exact text to replace: it must be in the file once, unless `replace_all`.'),
  new_string: ContentSchema.describe('What replaces it; empty to remove it.'),
  replace_all: z.boolean().default(false).describe('Replace every occurrence.'),
});

/** The tools of the assistant's memory: every conversation has them. */
export function memoryTools(): ChatTool[] {
  return [
    artemisTool(TOOL_NAMES.memoryRead, 'Reads a file of your memory.', FileInputSchema),
    artemisTool(
      TOOL_NAMES.memoryWrite,
      'Writes a file of your memory whole: creates it, or replaces all it holds.',
      WriteInputSchema,
    ),
    artemisTool(
      TOOL_NAMES.memoryReplace,
      'Replaces a text of a file of your memory, or removes it.',
      ReplaceInputSchema,
    ),
    artemisTool(
      TOOL_NAMES.memoryAppend,
      'Adds text at the end of a file of your memory, creating the file if need be.',
      AppendInputSchema,
    ),
    artemisTool(TOOL_NAMES.memoryDelete, 'Deletes a file of your memory.', FileInputSchema),
  ];
}

/** What the tools reach: the memory of the accounts. */
export type MemoryAccess = Pick<MemoryService, 'get' | 'write' | 'replace' | 'append' | 'forget'>;

export function createMemoryToolHandlers(
  memory: MemoryAccess,
  accountId: string,
): Readonly<Record<string, ToolHandler>> {
  return {
    [TOOL_NAMES.memoryRead]: withInput(FileInputSchema, async ({ file }) => {
      const { content } = await memory.get(accountId, file);
      return succeeded(content || 'The file is empty.');
    }),
    [TOOL_NAMES.memoryWrite]: withInput(WriteInputSchema, async ({ file, content }) => {
      const { name } = await memory.write(accountId, file, content);
      return succeeded(`Wrote ${name}.`);
    }),
    [TOOL_NAMES.memoryReplace]: withInput(ReplaceInputSchema, async (input) => {
      const { name, replaced } = await memory.replace(
        accountId,
        input.file,
        input.old_string,
        input.new_string,
        input.replace_all,
      );
      return succeeded(`Edited ${name} (${replaced} replaced).`);
    }),
    [TOOL_NAMES.memoryAppend]: withInput(AppendInputSchema, async ({ file, content }) => {
      const { name } = await memory.append(accountId, file, content);
      return succeeded(`Added to ${name}.`);
    }),
    [TOOL_NAMES.memoryDelete]: withInput(FileInputSchema, async ({ file }) => {
      await memory.forget(accountId, file);
      return succeeded(`Deleted ${file}.`);
    }),
  };
}
