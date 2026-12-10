import type { Tool } from '@anthropic-ai/sdk/resources/messages';
import { TOOL_NAMES } from '@ismou-workspace/artemis-contracts';
import { z } from 'zod';
import { MemoryCommandSchema } from '../memory/memory.service';
import type { MeliousToolDefinition } from '../melious/melious.gateway';
import { IMAGE_QUALITIES, IMAGE_SIZES, MAX_IMAGE_SOURCES } from '../openai/openai.gateway';
import { entityTools } from './entity-tools';

/** A tool Artemis sends to Melious, with the slug for its hosted-tool executor when applicable. */
export type ChatTool = Tool & { meliousSlug?: string };

/** What `save_to_project` takes: the model's input is checked against it before it runs. */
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

/** What `generate_image` takes: the model's input is checked against it before it runs. */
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
 * The tools Melious is given. Artemis executes Melious-hosted tools through its REST API and
 * handles its own tools locally. A conversation keeps the tools it started with.
 */
export function chatTools(
  { memory, images, entities }: ChatToolsOptions,
  hosted: readonly MeliousToolDefinition[],
): ChatTool[] {
  const meliousTools: ChatTool[] = hosted
    .flatMap((tool): ChatTool[] => {
      const name =
        tool.slug === 'web-search'
          ? TOOL_NAMES.webSearch
          : tool.slug === 'scrape-url'
            ? TOOL_NAMES.webFetch
            : tool.slug === 'code-execution'
              ? TOOL_NAMES.codeExecution
              : undefined;
      return name
        ? [
            {
              name,
              description: tool.description,
              input_schema: { ...tool.parameters, type: 'object' },
              meliousSlug: tool.slug,
            },
          ]
        : [];
    });
  return [
    ...meliousTools,
    ...(memory
      ? [
          artemisTool(
            TOOL_NAMES.memory,
            "Reads or updates the person's memory, when enabled.",
            MemoryCommandSchema,
          ),
        ]
      : []),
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
