import {
  FILE_LINK_SCHEME,
  ReactionInputSchema,
  TOOL_NAMES,
} from '@ismou-workspace/artemis-contracts';
import type { CompactionScope } from '../compaction/compaction.service';
import { createCompactionTools } from '../compaction/compaction-tools';
import type { ConversationFileService } from '../files/conversation-file.service';
import type { MeliousGateway } from '../melious/melious.gateway';
import { IMAGE_SOURCE_TYPES, type ImageSource, type OpenAiGateway } from '../openai/openai.gateway';
import { type Sandbox, uploadTo } from '../sandbox/sandbox.service';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import type { WebService } from '../web/web.service';
import {
  type ChatTool,
  type GenerateImageInput,
  GenerateImageInputSchema,
  SendMessageInputSchema,
  StaySilentInputSchema,
} from './chat-tools';
import { createEntityTools, type EntityToolsOptions } from './entity-tool-runner';
import { createSandboxToolHandlers } from './sandbox-tools';
import { type ToolHandler, withInput } from './tool-input';
import { failed, succeeded, type ToolOutcome } from './tool-outcome';
import { createWebToolHandlers } from './web-tools';

/** The tools reaching the person's entities and page: only conversations that have them. */
const ENTITY_TOOL_NAMES: ReadonlySet<string> = new Set([
  TOOL_NAMES.findEntities,
  TOOL_NAMES.readEntity,
  TOOL_NAMES.readEntityFile,
  TOOL_NAMES.describeEntityType,
  TOOL_NAMES.createEntity,
  TOOL_NAMES.updateEntity,
  TOOL_NAMES.deleteEntity,
  TOOL_NAMES.runEntityOperation,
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
  /** The person's computer, when the conversation has it. */
  sandbox?: Sandbox;
  web: Pick<WebService, 'search' | 'read'>;
  files: Pick<ConversationFileService, 'findByName' | 'content' | 'keep' | 'freeName'>;
  settings: Pick<ServiceSettingsService, 'find'>;
  openai: Pick<OpenAiGateway, 'drawImage'>;
  melious: Pick<MeliousGateway, 'executeTool'>;
  /** Melious's key, when one is set (its hosted tools need it). */
  meliousApiKey: string | undefined;
  tools: readonly ChatTool[];
  accountId: string;
  conversationId: string;
  /** The tools reaching the person's entities and page, when the conversation has them. */
  entities?: EntityToolsOptions;
  /**
   * The compacted history of the answer's path, read at each call: a chunk made during an answer
   * applies to the tools from the next request on.
   */
  compaction?: () => CompactionScope | undefined;
}

/**
 * Runs Melious-hosted tools through its API and Artemis tools locally, checking each input first.
 */
export function createToolRunner({
  sandbox,
  web,
  files,
  settings,
  openai,
  melious,
  meliousApiKey,
  tools,
  accountId,
  conversationId,
  entities,
  compaction,
}: ToolRunnerOptions) {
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
    // A copy goes to the computer, to work on it. The picture stands without it.
    const path = sandbox && (await uploadTo(sandbox, made, content, signal));
    const copy = path ? ` It is also at ${path}.` : '';
    return {
      ...succeeded(
        `Saved as “${made.name}”. Show it on a line of its own: ![${made.name}](${FILE_LINK_SCHEME}${made.name})${copy}`,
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
    if (!meliousApiKey)
      return failed("Melious's key is not set: an administrator sets it in Artemis's settings.");
    const response = await melious.executeTool(meliousApiKey, tool.meliousSlug, input, signal);
    if (!response.success)
      return failed(response.error ?? `Melious's ${tool.meliousSlug} tool failed.`);
    const result = response.result;
    const content =
      typeof result === 'string'
        ? result
        : (JSON.stringify(result, null, 2) ?? 'The tool returned no result.');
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
    ...(sandbox && createSandboxToolHandlers(sandbox)),
    // Artemis's own web tools (Brave or Exa): Melious's hosted ones run through its API below.
    ...(!tools.some((tool) => tool.name === TOOL_NAMES.webSearch && tool.meliousSlug) &&
      createWebToolHandlers(web)),
    [TOOL_NAMES.generateImage]: withInput(GenerateImageInputSchema, generateImage),
    // The message reaches the person as the call's input shows it: nothing more to do here.
    [TOOL_NAMES.sendMessage]: withInput(SendMessageInputSchema, () => succeeded('Sent.')),
    // The reaction shows under the person's message as the call's input shows it: nothing more to do.
    [TOOL_NAMES.react]: withInput(ReactionInputSchema, () => succeeded('Reacted.')),
    // The answer ends after this step (see the answer writer): nothing more to do here.
    [TOOL_NAMES.staySilent]: withInput(StaySilentInputSchema, () => succeeded('Silent.')),
    ...(entities && createEntityTools(entities)),
  };
  const compactionHandlers = (): Readonly<Record<string, ToolHandler>> => {
    const scope = compaction?.();
    return scope ? createCompactionTools(scope) : {};
  };

  return {
    /** Runs one tool call. A tool that fails tells Melious why: the answer goes on. */
    async run(
      name: string,
      input: unknown,
      signal: AbortSignal,
      toolUseId: string,
    ): Promise<ToolOutcome> {
      const handler = handlers[name] ?? compactionHandlers()[name];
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
