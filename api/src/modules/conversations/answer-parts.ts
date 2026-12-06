import type { ContentBlock } from '@anthropic-ai/sdk/resources/messages';
import type { AssistantPart, ToolResult, ToolStatus } from '@ismou-workspace/artemis-contracts';
import type { AnswerContent } from './message-content';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A tool is running until it gave its output, unless the answer ended first. */
function toolStatus(output: ToolResult | undefined, running: boolean): ToolStatus {
  if (output) return output.error === null ? 'done' : 'failed';
  return running ? 'running' : 'failed';
}

/**
 * The part people see for one block Claude wrote: its reasoning, its text, a tool it called
 * with what it gave. Hidden reasoning shows nothing.
 */
export function partOfBlock(
  block: ContentBlock,
  output: ToolResult | undefined,
  running: boolean,
): AssistantPart | undefined {
  switch (block.type) {
    case 'thinking':
      return { kind: 'thinking', text: block.thinking };
    case 'text':
      return { kind: 'text', text: block.text };
    case 'tool_use':
      return {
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

/** An answer as people see it: what memory recalled, then every block Claude wrote, in order. */
export function answerParts(
  content: AnswerContent,
  memories: readonly string[],
  running: boolean,
): AssistantPart[] {
  const parts: AssistantPart[] = [];
  if (memories.length > 0) parts.push({ kind: 'memory', memories: [...memories] });
  for (const step of content.steps) {
    for (const block of step.blocks) {
      const output = block.type === 'tool_use' ? step.outputs[block.id] : undefined;
      const part = partOfBlock(block, output, running);
      if (part) parts.push(part);
    }
  }
  return parts;
}
