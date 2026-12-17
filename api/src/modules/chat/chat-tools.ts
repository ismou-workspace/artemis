import type { Tool } from '@anthropic-ai/sdk/resources/messages';
import { ReactionInputSchema, TOOL_NAMES } from '@ismou-workspace/artemis-contracts';
import { z } from 'zod';
import {
  ReadSummarySchema,
  ReadTurnsSchema,
  SearchSummariesSchema,
  SearchTurnsSchema,
} from '../compaction/compaction-tools';
import type { MeliousToolDefinition } from '../melious/melious.gateway';
import { MemoryCommandSchema } from '../memory/memory.service';
import { IMAGE_QUALITIES, IMAGE_SIZES, MAX_IMAGE_SOURCES } from '../openai/openai.gateway';
import { entityTools } from './entity-tools';

/** A tool Artemis sends to Melious, with the slug for its hosted-tool executor when applicable. */
export type ChatTool = Tool & { meliousSlug?: string };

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

/** What `send_message` takes: one message, shown to the person as it is written. */
export const SendMessageInputSchema = z.object({
  text: z
    .string()
    .min(1)
    .max(4000)
    .describe(
      'The message, in Markdown: what the person reads in a bubble of its own. Short, like an SMS.',
    ),
});

export type SendMessageInput = z.output<typeof SendMessageInputSchema>;

/** What `stay_silent` takes: nothing. */
export const StaySilentInputSchema = z.object({});

/** A tool of Artemis's, its input described by `schema`. */
function artemisTool(name: string, description: string, schema: z.ZodType): Tool {
  const { $schema: _, ...inputSchema } = z.toJSONSchema(schema, { io: 'input' });
  return {
    name,
    description,
    input_schema: { ...inputSchema, type: 'object' },
  };
}

/**
 * The tools of compacted history, given with each request once the path has a summary. They are
 * not stored with the conversation: a conversation that never compacted never has them.
 */
export function compactionTools(): ChatTool[] {
  return [
    artemisTool(
      TOOL_NAMES.searchSummaries,
      'Searches the summaries of the earlier turns of this conversation, which were compacted. Returns each summary id, its turns and an excerpt.',
      SearchSummariesSchema,
    ),
    artemisTool(
      TOOL_NAMES.readSummary,
      'Reads the full text of a summary by its id, with what its turns did (tool calls and their outcomes).',
      ReadSummarySchema,
    ),
    artemisTool(
      TOOL_NAMES.searchTurns,
      'Searches the verbatim text of the compacted turns, for exact wording (an id, a quote, a figure).',
      SearchTurnsSchema,
    ),
    artemisTool(
      TOOL_NAMES.readTurns,
      'Reads the verbatim text of compacted turns, by the ids that search_turns gives.',
      ReadTurnsSchema,
    ),
  ];
}

export interface ChatToolsOptions {
  /** The assistant draws pictures: OpenAI is set. */
  images: boolean;
}

/**
 * The tools Melious is given. Artemis executes Melious-hosted tools through its REST API and
 * handles its own tools locally. A conversation keeps the tools it started with.
 */
export function chatTools(
  { images }: ChatToolsOptions,
  hosted: readonly MeliousToolDefinition[],
): ChatTool[] {
  const meliousTools: ChatTool[] = hosted.flatMap((tool): ChatTool[] => {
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
    artemisTool(TOOL_NAMES.memory, "Reads or updates the person's memory.", MemoryCommandSchema),
    artemisTool(
      TOOL_NAMES.sendMessage,
      'Sends a message to the person now, in a bubble of its own, while you keep working: before a long task, or between its steps, say what you are doing. Your final answer is still written as your reply, after the messages you sent.',
      SendMessageInputSchema,
    ),
    artemisTool(
      TOOL_NAMES.react,
      "Reacts to the person's last message with one emoji, shown under its bubble: a laugh, a thanks, a heart. It is not a message: alone, it is a reply; with your answer, it goes with it.",
      ReactionInputSchema,
    ),
    artemisTool(
      TOOL_NAMES.staySilent,
      'Ends your turn without a message. Call it last, after `react` alone when a reaction is all you give, or when there is nothing to say. Once called, your turn is over.',
      StaySilentInputSchema,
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
    ...entityTools(),
  ];
}
