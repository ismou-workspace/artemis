import type { ContentBlock, TextCitation } from '@anthropic-ai/sdk/resources/messages';
import type {
  AssistantPart,
  Source,
  ToolResult,
  ToolStatus,
} from '@ismou-workspace/artemis-contracts';
import type { AnswerContent, BlockTime } from './message-content';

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
 * The part people see for one block Claude wrote: its reasoning, its text with the pages it
 * cites, a tool it called (Claude's own or Artemis's) with what came of it, and when it was
 * written. Hidden reasoning, and the results of Claude's tools (`output` carries them), show
 * nothing of their own.
 */
export function partOfBlock(
  block: ContentBlock,
  output: ToolResult | undefined,
  running: boolean,
  time: BlockTime | null | undefined,
): AssistantPart | undefined {
  const timing = { startedAt: isoOf(time?.startedAt), endedAt: isoOf(time?.endedAt) };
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
        input: isRecord(block.input) ? block.input : {},
        status: toolStatus(output, running),
        result: output ?? null,
      };
    default:
      return undefined;
  }
}

/**
 * An answer as people see it: every block Claude wrote, in order. A call of Claude's own tools
 * may get its output in a later step (Claude paused while it ran).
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
  }
  return parts;
}
