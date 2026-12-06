import type { ToolResultBlockParam } from '@anthropic-ai/sdk/resources/messages';
import { TOOL_NAMES, type ToolResult } from '@ismou-workspace/artemis-contracts';
import type { z } from 'zod';
import type { ConversationFileService } from '../files/conversation-file.service';
import {
  type MemoryCommand,
  MemoryCommandSchema,
  type MemoryService,
} from '../memory/memory.service';
import type { ProjectService } from '../projects/project.service';
import { type SaveToProjectInput, SaveToProjectInputSchema } from './chat-tools';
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

type ToolHandler = (input: unknown) => Promise<ToolOutcome>;

/** A tool that runs once its input is checked: an invalid one is an error for Claude to fix. */
function withInput<Schema extends z.ZodType>(
  schema: Schema,
  handle: (input: z.output<Schema>) => Promise<ToolOutcome> | ToolOutcome,
): ToolHandler {
  return async (input) => {
    const parsed = schema.safeParse(input);
    if (parsed.success) return handle(parsed.data);
    const issues = parsed.error.issues.map(
      (issue) => `${issue.path.join('.') || 'input'}: ${issue.message}`,
    );
    return failed(`Invalid input: ${issues.join('; ')}`);
  };
}

export interface ToolRunnerOptions {
  memory: Pick<MemoryService, 'enabledFor' | 'run'>;
  files: Pick<ConversationFileService, 'findByName' | 'content'>;
  projects: Pick<ProjectService, 'save'>;
  /** The conversation's project, if it is in one. */
  project: { id: string; name: string } | undefined;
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
  project,
  accountId,
  conversationId,
}: ToolRunnerOptions) {
  function remember(input: MemoryCommand): ToolOutcome {
    if (!memory.enabledFor(accountId)) {
      return failed(
        'Memory is off: the person turned it off in their settings. Answer without it, and remember nothing.',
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

  const handlers: Readonly<Record<string, ToolHandler>> = {
    [TOOL_NAMES.memory]: withInput(MemoryCommandSchema, remember),
    [TOOL_NAMES.saveToProject]: withInput(SaveToProjectInputSchema, saveToProject),
  };

  return {
    /** Runs one tool call. A tool that fails tells Claude why: the answer goes on. */
    async run(name: string, input: unknown, signal: AbortSignal): Promise<ToolOutcome> {
      const handler = handlers[name];
      if (!handler) return failed(`There is no tool named ${name}.`);
      try {
        return await handler(input);
      } catch (error) {
        if (signal.aborted) throw error;
        return failed(errorMessage(error));
      }
    },
  };
}

export type ToolRunner = ReturnType<typeof createToolRunner>;
