import type { Tool, ToolUnion } from '@anthropic-ai/sdk/resources/messages';
import { TOOL_NAMES } from '@ismou-workspace/artemis-contracts';
import { z } from 'zod';
import { IMAGE_QUALITIES, IMAGE_SIZES, MAX_IMAGE_SOURCES } from '../openai/openai.gateway';
import { entityTools } from './entity-tools';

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

/** What `generate_image` takes: Claude's input is checked against it before it runs. */
export const GenerateImageInputSchema = z.object({
  prompt: z
    .string()
    .min(1)
    .max(32_000)
    .describe(
      'What to draw, in detail: the subject, the style, the composition, the colours, any text it shows. To edit pictures, the change to make.',
    ),
  name: z
    .string()
    .min(1)
    .max(200)
    .regex(/^[^/\\]+$/, 'A file name, without a folder.')
    .describe(
      'The name of the PNG file it is saved as, without spaces (`red-fox.png`). A name already taken gets a number.',
    ),
  size: z
    .enum(IMAGE_SIZES)
    .default('auto')
    .describe('Square, landscape or portrait; `auto` lets the model choose from the prompt.'),
  quality: z
    .enum(IMAGE_QUALITIES)
    .default('auto')
    .describe('Higher takes longer; `low` for a quick draft.'),
  sources: z
    .array(z.string().min(1).max(255))
    .max(MAX_IMAGE_SOURCES)
    .default([])
    .describe(
      'To edit pictures or start from them: the names of files of this conversation (PNG, JPEG or WebP), ones the person attached or earlier generated images.',
    ),
});

export type GenerateImageInput = z.output<typeof GenerateImageInputSchema>;

/** A tool of Artemis's, its input described by `schema`. */
function artemisTool(name: string, description: string, schema: z.ZodType): Tool {
  const { $schema: _, ...inputSchema } = z.toJSONSchema(schema, { io: 'input' });
  return {
    name,
    description,
    input_schema: { ...inputSchema, type: 'object' },
    // Inputs stream as Claude writes them; each is checked once whole.
    eager_input_streaming: true,
  };
}

export interface ChatToolsOptions {
  /** The assistant has its memory tool: the person lets it remember them. */
  memory: boolean;
  /** The assistant draws pictures: OpenAI is set. */
  images: boolean;
  /**
   * The assistant reaches the person's entities through the core, and acts on the page they
   * write from: every conversation but a temporary one knowing nothing of them.
   */
  entities: boolean;
}

/**
 * The tools Claude is given. Claude's own run at Anthropic: it searches and reads the web, and
 * runs code in a container of the conversation (its files stay there, those it writes in
 * `$OUTPUT_DIR` come back to Artemis). Artemis runs the others: memory, kept in its database,
 * saving to a project, and pictures drawn by OpenAI. A conversation keeps the tools it started
 * with: Claude's earlier reasoning holds only with the same tools.
 */
export function chatTools({ memory, images, entities }: ChatToolsOptions): ToolUnion[] {
  return [
    { type: 'web_search_20260209', name: TOOL_NAMES.webSearch },
    { type: 'web_fetch_20260209', name: TOOL_NAMES.webFetch },
    { type: 'code_execution_20260521', name: TOOL_NAMES.codeExecution },
    ...(memory ? [{ type: 'memory_20250818', name: TOOL_NAMES.memory } as const] : []),
    artemisTool(
      TOOL_NAMES.saveToProject,
      "Saves a file of this conversation to its project, in place of the project's file of the same name: the project's other conversations are given it. Only in a conversation of a project.",
      SaveToProjectInputSchema,
    ),
    ...(images
      ? [
          artemisTool(
            TOOL_NAMES.generateImage,
            "Draws a picture with OpenAI's GPT Image, or edits pictures of this conversation (`sources`), and saves it as a PNG file of the conversation. Drawing takes up to a minute or two. Returns the file's name, to show it as an image.",
            GenerateImageInputSchema,
          ),
        ]
      : []),
    ...(entities ? entityTools() : []),
  ];
}
