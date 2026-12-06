import type { Tool, ToolUnion } from '@anthropic-ai/sdk/resources/messages';
import { TOOL_NAMES } from '@ismou-workspace/artemis-contracts';
import { z } from 'zod';

/** What `save_to_project` takes: Claude's input is checked against it before it runs. */
export const SaveToProjectInputSchema = z.object({
  file: z
    .string()
    .min(1)
    .max(255)
    .describe(
      'The name of a file of this conversation: one you wrote in $OUTPUT_DIR, or one the person attached.',
    ),
  name: z
    .string()
    .min(1)
    .max(255)
    .optional()
    .describe('Its name in the project (the same name unless given).'),
});

export type SaveToProjectInput = z.output<typeof SaveToProjectInputSchema>;

function saveToProjectTool(): Tool {
  const { $schema: _, ...inputSchema } = z.toJSONSchema(SaveToProjectInputSchema, { io: 'input' });
  return {
    name: TOOL_NAMES.saveToProject,
    description:
      "Saves a file of this conversation to its project, in place of the project's file of the same name: the project's other conversations are given it. Only in a conversation of a project.",
    input_schema: { ...inputSchema, type: 'object' },
    // Inputs stream as Claude writes them; each is checked once whole.
    eager_input_streaming: true,
  };
}

export interface ChatToolsOptions {
  /** The person lets the assistant remember them: it has its memory tool. */
  memory: boolean;
}

/**
 * The tools Claude is given. Claude's own run at Anthropic: it searches and reads the web, and
 * runs code in a container of the conversation (its files stay there, those it writes in
 * `$OUTPUT_DIR` come back to Artemis). Artemis runs the others: memory, kept in its database,
 * and saving to a project. A conversation keeps the tools it started with: Claude's earlier
 * reasoning holds only with the same tools.
 */
export function chatTools({ memory }: ChatToolsOptions): ToolUnion[] {
  return [
    { type: 'web_search_20260209', name: TOOL_NAMES.webSearch },
    { type: 'web_fetch_20260209', name: TOOL_NAMES.webFetch },
    { type: 'code_execution_20260521', name: TOOL_NAMES.codeExecution },
    ...(memory ? [{ type: 'memory_20250818', name: TOOL_NAMES.memory } as const] : []),
    saveToProjectTool(),
  ];
}
