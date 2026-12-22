import type { ContentBlock, TextCitation } from '@anthropic-ai/sdk/resources/messages';
import type { MessageEntity, Source, ToolResult, Wait } from '@ismou-workspace/artemis-contracts';
import type { AnswerContent, BlockTime, EntitySnapshot, SharedFile } from './message-content';

/** `waiting`: the tool waits for the person (a change to confirm) or the page (an action). */
export type ToolStatus = 'running' | 'waiting' | 'done' | 'failed';

/**
 * When a part was written: the time it began, and the time it ended (a tool's, when its result
 * came back); `null` while it goes on.
 */
interface PartTimes {
  startedAt: string | null;
  endedAt: string | null;
  /** A tool's: how long it waited behind the other calls of its request before it ran. */
  queuedMs?: number;
}

/**
 * One part of an answer, in the order it was written: a summary of Melious's reasoning, text for
 * the person (in Markdown, with the pages it cites: one answer's text may run over several
 * parts), or a tool it ran, with what came of it. Clients get it as UI message parts
 * (`ui-messages.ts`).
 */
export type AssistantPart =
  | (PartTimes & { kind: 'thinking'; text: string })
  | (PartTimes & { kind: 'text'; text: string; sources: Source[] })
  /** What the person sent while the answer went on (a steer), where it joined the answer. */
  | {
      kind: 'steer';
      id: string;
      text: string;
      fileIds: string[];
      entities: MessageEntity[];
      at: string;
    }
  /** A file of the person's computer the text before links to. */
  | ({ kind: 'file' } & SharedFile)
  | (PartTimes & {
      kind: 'tool';
      id: string;
      tool: string;
      /** Whether a historical server-side tool call came from the provider. */
      providerExecuted: boolean;
      input: Record<string, unknown>;
      status: ToolStatus;
      result: ToolResult | null;
      /** What it waits for, while `waiting`. */
      wait?: Wait;
    });

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A tool is running until it gave its output, unless the answer ended first. */
function toolStatus(output: ToolResult | undefined, running: boolean): ToolStatus {
  if (output) return output.error === null ? 'done' : 'failed';
  return running ? 'running' : 'failed';
}

const isoOf = (time: number | null | undefined) =>
  time == null ? null : new Date(time).toISOString();

/** The pages a text cites, once each. */
function sourcesOf(citations: readonly TextCitation[] | null): Source[] {
  const sources = new Map<string, Source>();
  for (const citation of citations ?? []) {
    if (citation.type === 'web_search_result_location' && !sources.has(citation.url)) {
      sources.set(citation.url, { title: citation.title, url: citation.url });
    }
  }
  return [...sources.values()];
}

/**
 * The part people see for one block Melious wrote: its reasoning, its text with the pages it
 * cites, a tool it called (Melious's own or Artemis's) with what came of it, and when it was
 * written. Hidden reasoning, and the results of Melious's tools (`output` carries them), show
 * nothing of their own.
 */
export function partOfBlock(
  block: ContentBlock,
  output: ToolResult | undefined,
  running: boolean,
  time: BlockTime | null | undefined,
): AssistantPart | undefined {
  const timing = {
    startedAt: isoOf(time?.startedAt),
    endedAt: isoOf(time?.endedAt),
    ...(time?.queuedMs !== undefined && { queuedMs: time.queuedMs }),
  };
  switch (block.type) {
    case 'thinking':
      return { kind: 'thinking', text: block.thinking, ...timing };
    case 'text':
      return { kind: 'text', text: block.text, sources: sourcesOf(block.citations), ...timing };
    case 'tool_use':
    case 'server_tool_use':
      return {
        ...timing,
        kind: 'tool',
        id: block.id,
        tool: block.name,
        providerExecuted: block.type === 'server_tool_use',
        input: isRecord(block.input) ? block.input : {},
        status: toolStatus(output, running),
        result: output ?? null,
      };
    default:
      return undefined;
  }
}

/** An attached entity, as the answer shows it: its snapshot without the data given to Melious. */
export function entityOf({ data: _data, cut: _cut, fileNote: _note, ...entity }: EntitySnapshot) {
  return entity satisfies MessageEntity;
}

/**
 * An answer as people see it: every block Melious wrote, in order, and what the person sent
 * meanwhile after each step's results. A call of Melious's own tools may get its output in a later
 * step (Melious paused while it ran).
 */
export function answerParts(content: AnswerContent, running: boolean): AssistantPart[] {
  const outputs = Object.assign({}, ...content.steps.map((step) => step.outputs)) as Record<
    string,
    ToolResult
  >;
  const parts: AssistantPart[] = [];
  for (const step of content.steps) {
    for (const [index, block] of step.blocks.entries()) {
      const output =
        block.type === 'tool_use' || block.type === 'server_tool_use'
          ? outputs[block.id]
          : undefined;
      const part = partOfBlock(block, output, running, step.times[index]);
      if (part) parts.push(part);
    }
    for (const shared of step.shared ?? []) parts.push({ kind: 'file', ...shared });
    for (const steer of step.steers ?? []) {
      parts.push({
        kind: 'steer',
        id: steer.id ?? steer.at,
        text: steer.text,
        fileIds: steer.fileIds,
        entities: steer.entities.map(entityOf),
        at: steer.at,
      });
    }
  }
  return parts;
}
