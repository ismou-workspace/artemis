import type { ToolResultBlockParam } from '@anthropic-ai/sdk/resources/messages';
import { FILE_LINK_SCHEME, TOOL_NAMES, type ToolResult } from '@ismou-workspace/artemis-contracts';
import type { z } from 'zod';
import type { ConversationFileService } from '../files/conversation-file.service';
import {
  type MemoryCommand,
  MemoryCommandSchema,
  type MemoryService,
} from '../memory/memory.service';
import { IMAGE_SOURCE_TYPES, type ImageSource, type OpenAiGateway } from '../openai/openai.gateway';
import type { ProjectService } from '../projects/project.service';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import {
  type GenerateImageInput,
  GenerateImageInputSchema,
  type SaveToProjectInput,
  SaveToProjectInputSchema,
} from './chat-tools';
import { NO_RESULT } from './server-tool-results';

/** What came of a tool: what Claude is given back, and what people see. */
export interface ToolOutcome {
  content: ToolResultBlockParam['content'];
  isError: boolean;
  output: ToolResult;
}

function succeeded(content: string, output: Partial<ToolResult> = {}): ToolOutcome {
  return { content, isError: false, output: { ...NO_RESULT, ...output } };
}

function failed(error: string): ToolOutcome {
  return { content: error, isError: true, output: { ...NO_RESULT, error } };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

type ToolHandler = (input: unknown, signal: AbortSignal) => Promise<ToolOutcome>;

/** A tool that runs once its input is checked: an invalid one is an error for Claude to fix. */
function withInput<Schema extends z.ZodType>(
  schema: Schema,
  handle: (input: z.output<Schema>, signal: AbortSignal) => Promise<ToolOutcome> | ToolOutcome,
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

/** A picture's file name, ending in `.png` (what GPT Image gives). */
function pngNameOf(name: string): string {
  return `${name.replace(/\.(png|jpe?g|webp)$/i, '')}.png`;
}

export interface ToolRunnerOptions {
  memory: Pick<MemoryService, 'enabledFor' | 'run'>;
  files: Pick<ConversationFileService, 'findByName' | 'content' | 'keep' | 'freeName'>;
  projects: Pick<ProjectService, 'save'>;
  settings: Pick<ServiceSettingsService, 'find'>;
  openai: Pick<OpenAiGateway, 'drawImage'>;
  /** The conversation's project, if it is in one. */
  project: { id: string; name: string } | undefined;
  /** A temporary conversation: memory is read, never written. */
  temporary: boolean;
  accountId: string;
  conversationId: string;
}

/**
 * Runs the tools of Artemis's that Claude calls during one turn (Anthropic runs Claude's own),
 * each input checked first.
 */
export function createToolRunner({
  memory,
  files,
  projects,
  settings,
  openai,
  project,
  temporary,
  accountId,
  conversationId,
}: ToolRunnerOptions) {
  function remember(input: MemoryCommand): ToolOutcome {
    if (!memory.enabledFor(accountId)) {
      return failed(
        'Memory is off: the person turned it off in their settings. Answer without it, and remember nothing.',
      );
    }
    if (temporary && input.command !== 'view') {
      return failed(
        'This is a temporary chat: nothing of it is saved to memory. Tell the person if they asked you to remember something.',
      );
    }
    const { text, isError } = memory.run(accountId, input);
    return isError ? failed(text) : succeeded(text);
  }

  async function saveToProject(input: SaveToProjectInput): Promise<ToolOutcome> {
    if (!project) return failed('This conversation is not in a project.');
    const file = files.findByName(conversationId, input.file);
    if (!file) {
      return failed(
        `This conversation has no file named “${input.file}”: write it at the top of $OUTPUT_DIR first.`,
      );
    }
    const saved = await projects.save(project.id, {
      name: input.name ?? file.name,
      contentType: file.contentType,
      content: await files.content(file),
    });
    return succeeded(
      `Saved “${saved.name}” to the project “${project.name}”: its conversations are given it from their next message.`,
    );
  }

  async function generateImage(
    input: GenerateImageInput,
    signal: AbortSignal,
  ): Promise<ToolOutcome> {
    const credentials = settings.find('openai');
    if (!credentials) {
      return failed(
        'Pictures are not set up any more: an administrator removed OpenAI. Tell the person you cannot draw now.',
      );
    }
    const sources: ImageSource[] = [];
    for (const name of new Set(input.sources)) {
      const file = files.findByName(conversationId, name);
      if (!file) return failed(`This conversation has no file named “${name}”.`);
      if (!(IMAGE_SOURCE_TYPES as readonly string[]).includes(file.contentType)) {
        return failed(
          `“${name}” is not a PNG, JPEG or WebP picture: GPT Image can't start from it.`,
        );
      }
      sources.push({ name, contentType: file.contentType, content: await files.content(file) });
    }
    const content = await openai.drawImage(
      credentials.key,
      { prompt: input.prompt, size: input.size, quality: input.quality, sources },
      signal,
    );
    const made = await files.keep({
      accountId,
      conversationId,
      claudeFileId: null,
      name: files.freeName(conversationId, pngNameOf(input.name)),
      contentType: 'image/png',
      content,
    });
    return succeeded(
      `Saved as “${made.name}”. Show it on a line of its own: ![${made.name}](${FILE_LINK_SCHEME}${made.name})`,
      { files: [made] },
    );
  }

  const handlers: Readonly<Record<string, ToolHandler>> = {
    [TOOL_NAMES.memory]: withInput(MemoryCommandSchema, remember),
    [TOOL_NAMES.saveToProject]: withInput(SaveToProjectInputSchema, saveToProject),
    [TOOL_NAMES.generateImage]: withInput(GenerateImageInputSchema, generateImage),
  };

  return {
    /** Runs one tool call. A tool that fails tells Claude why: the answer goes on. */
    async run(name: string, input: unknown, signal: AbortSignal): Promise<ToolOutcome> {
      const handler = handlers[name];
      if (!handler) return failed(`There is no tool named ${name}.`);
      try {
        return await handler(input, signal);
      } catch (error) {
        if (signal.aborted) throw error;
        return failed(errorMessage(error));
      }
    },
  };
}

export type ToolRunner = ReturnType<typeof createToolRunner>;
