import type { ToolResultBlockParam } from '@anthropic-ai/sdk/resources/messages';
import type { ToolResult } from '@ismou-workspace/artemis-contracts';
import { NO_RESULT } from './server-tool-results';

/** What came of a tool: what Claude is given back, and what people see. */
export interface ToolOutcome {
  content: ToolResultBlockParam['content'];
  isError: boolean;
  output: ToolResult;
  /** Files of Claude's Files API to copy into its container, with this result. */
  uploads?: string[];
}

export function succeeded(content: string, output: Partial<ToolResult> = {}): ToolOutcome {
  return { content, isError: false, output: { ...NO_RESULT, ...output } };
}

export function failed(error: string): ToolOutcome {
  return { content: error, isError: true, output: { ...NO_RESULT, error } };
}
