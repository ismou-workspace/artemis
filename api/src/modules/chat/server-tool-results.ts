import type { ContentBlock } from '@anthropic-ai/sdk/resources/messages';
import type { ToolResult } from '@ismou-workspace/artemis-contracts';

/** The most of an output people see in the answer. */
const MAX_OUTPUT_SHOWN = 8_000;

/** What a tool gave when it gave nothing of note. */
export const NO_RESULT: ToolResult = {
  output: null,
  exitCode: null,
  sources: [],
  files: [],
  error: null,
};

/** The start and the end of a long text, the middle left out. */
export function shorten(text: string, limit = MAX_OUTPUT_SHOWN): string {
  if (text.length <= limit) return text;
  const half = Math.floor(limit / 2);
  return `${text.slice(0, half)}\n… (${text.length - limit} characters left out) …\n${text.slice(-half)}`;
}

/** Why a tool the provider ran failed (`max_uses_exceeded`: "max uses exceeded"). */
const failure = (code: string): ToolResult => ({ ...NO_RESULT, error: code.replaceAll('_', ' ') });

/**
 * What came of a call the model's provider ran itself (the web), from the block that answers it;
 * `undefined` for any other block.
 */
export function serverToolOutcome(
  block: ContentBlock,
): { toolUseId: string; output: ToolResult } | undefined {
  if (block.type === 'web_search_tool_result') {
    const { content, tool_use_id: toolUseId } = block;
    if (!Array.isArray(content)) return { toolUseId, output: failure(content.error_code) };
    const sources = content.map((result) => ({ title: result.title, url: result.url }));
    return { toolUseId, output: { ...NO_RESULT, sources } };
  }
  if (block.type === 'web_fetch_tool_result') {
    const { content, tool_use_id: toolUseId } = block;
    if (content.type === 'web_fetch_tool_result_error') {
      return { toolUseId, output: failure(content.error_code) };
    }
    const sources = [{ title: content.content.title, url: content.url }];
    return { toolUseId, output: { ...NO_RESULT, sources } };
  }
  return undefined;
}
