import { FILE_LINK_SCHEME, TOOL_NAMES } from '@ismou-workspace/artemis-contracts';
import type { ConversationFileService } from '../files/conversation-file.service';
import {
  type MemoryCommand,
  MemoryCommandSchema,
  type MemoryService,
} from '../memory/memory.service';
import type { MeliousGateway } from '../melious/melious.gateway';
import { IMAGE_SOURCE_TYPES, type ImageSource, type OpenAiGateway } from '../openai/openai.gateway';
import type { ProjectService } from '../projects/project.service';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import {
  type ChatTool,
  type GenerateImageInput,
  GenerateImageInputSchema,
  type SaveToProjectInput,
  SaveToProjectInputSchema,
} from './chat-tools';
import { createEntityTools, type EntityToolsOptions } from './entity-tool-runner';
import { type ToolHandler, withInput } from './tool-input';
import { failed, succeeded, type ToolOutcome } from './tool-outcome';

/** The tools reaching the person's entities and page: only conversations that have them. */
const ENTITY_TOOL_NAMES: ReadonlySet<string> = new Set([
  TOOL_NAMES.findEntities,
  TOOL_NAMES.readEntity,
  TOOL_NAMES.readEntityFile,
  TOOL_NAMES.describeEntityType,
  TOOL_NAMES.createEntity,
  TOOL_NAMES.updateEntity,
  TOOL_NAMES.deleteEntity,
  TOOL_NAMES.pageAction,
]);

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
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
  melious: Pick<MeliousGateway, 'executeTool'>;
  meliousApiKey: string;
  tools: readonly ChatTool[];
  /** The conversation's project, if it is in one. */
  project: { id: string; name: string } | undefined;
  /** A temporary conversation: memory is read, never written. */
  temporary: boolean;
  accountId: string;
  conversationId: string;
  /** The tools reaching the person's entities and page, when the conversation has them. */
  entities?: EntityToolsOptions;
}

/**
 * Runs Melious-hosted tools through its API and Artemis tools locally, checking each input first.
 */
export function createToolRunner({
  memory,
  files,
  projects,
  settings,
  openai,
  melious,
  meliousApiKey,
  tools,
  project,
  temporary,
  accountId,
  conversationId,
  entities,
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
      name: files.freeName(conversationId, pngNameOf(input.name)),
      contentType: 'image/png',
      content,
    });
    return {
      ...succeeded(
        `Saved as “${made.name}”. Show it on a line of its own: ![${made.name}](${FILE_LINK_SCHEME}${made.name})`,
        { files: [made] },
      ),
      fileIds: [made.id],
    };
  }

  async function runMeliousTool(
    name: string,
    input: Record<string, unknown>,
    signal: AbortSignal,
  ): Promise<ToolOutcome | undefined> {
    const tool = tools.find((candidate) => candidate.name === name && candidate.meliousSlug);
    if (!tool?.meliousSlug) return undefined;
    const response = await melious.executeTool(
      meliousApiKey,
      tool.meliousSlug,
      input,
      signal,
    );
    if (!response.success) return failed(response.error ?? `Melious's ${tool.meliousSlug} tool failed.`);
    const result = response.result;
    const content =
      typeof result === 'string'
        ? result
        : JSON.stringify(result, null, 2) ?? 'The tool returned no result.';
    const sources = Array.isArray(result)
      ? result.flatMap((entry): { title: string; url: string }[] => {
          if (typeof entry !== 'object' || entry === null) return [];
          const item = entry as { title?: unknown; url?: unknown };
          return typeof item.url === 'string'
            ? [{ title: typeof item.title === 'string' ? item.title : item.url, url: item.url }]
            : [];
        })
      : [];
    return succeeded(content, { output: content, sources });
  }

  const handlers: Readonly<Record<string, ToolHandler>> = {
    [TOOL_NAMES.memory]: withInput(MemoryCommandSchema, remember),
    [TOOL_NAMES.saveToProject]: withInput(SaveToProjectInputSchema, saveToProject),
    [TOOL_NAMES.generateImage]: withInput(GenerateImageInputSchema, generateImage),
    ...(entities && createEntityTools(entities)),
  };

  return {
    /** Runs one tool call. A tool that fails tells Melious why: the answer goes on. */
    async run(
      name: string,
      input: unknown,
      signal: AbortSignal,
      toolUseId: string,
    ): Promise<ToolOutcome> {
      const handler = handlers[name];
      if (!handler) {
        try {
          const hosted = await runMeliousTool(
            name,
            typeof input === 'object' && input !== null && !Array.isArray(input)
              ? (input as Record<string, unknown>)
              : {},
            signal,
          );
          if (hosted) return hosted;
        } catch (error) {
          if (signal.aborted) throw error;
          return failed(errorMessage(error));
        }
      }
      if (!handler && ENTITY_TOOL_NAMES.has(name)) {
        return failed(
          'This conversation can’t reach the person’s other apps (it started without them): nothing was done. Tell them to ask in a new conversation.',
        );
      }
      if (!handler) return failed(`There is no tool named ${name}.`);
      try {
        return await handler(input, signal, toolUseId);
      } catch (error) {
        if (signal.aborted) throw error;
        return failed(errorMessage(error));
      }
    },
  };
}

export type ToolRunner = ReturnType<typeof createToolRunner>;
