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

/** What one of Melious's own tools gave, from its result block. */
export interface ServerToolOutcome {
  /** The call it answers (`server_tool_use.id`). */
  toolUseId: string;
  output: ToolResult;
  /** The files it made, in Melious's Files API: Artemis keeps them with the conversation. */
  madeFileIds: string[];
}

/** Why a tool of Melious's failed, as Anthropic says it (`max_uses_exceeded`: "max uses exceeded"). */
const failure = (code: string, message?: string | null): ToolResult => ({
  ...NO_RESULT,
  error: message || code.replaceAll('_', ' '),
});

/** What a command printed, both streams together. */
function printed(stdout: string, stderr: string): string | null {
  const shown = [stdout, stderr].filter(Boolean).join('\n');
  return shown ? shorten(shown) : null;
}

/**
 * What came of a call of one of Melious's tools (the web, code execution), from the block that
 * answers it; `undefined` for any other block. Anthropic ran it: Melious has its result already.
 */
export function serverToolOutcome(block: ContentBlock): ServerToolOutcome | undefined {
  const toolUseId = 'tool_use_id' in block ? block.tool_use_id : '';
  const outcome = (output: ToolResult, madeFileIds: string[] = []) => ({
    toolUseId,
    output,
    madeFileIds,
  });
  switch (block.type) {
    case 'web_search_tool_result': {
      const { content } = block;
      if (!Array.isArray(content)) return outcome(failure(content.error_code));
      return outcome({
        ...NO_RESULT,
        sources: content.map((result) => ({ title: result.title, url: result.url })),
      });
    }
    case 'web_fetch_tool_result': {
      const { content } = block;
      if (content.type === 'web_fetch_tool_result_error') {
        return outcome(failure(content.error_code));
      }
      return outcome({
        ...NO_RESULT,
        sources: [{ title: content.content.title, url: content.url }],
      });
    }
    case 'bash_code_execution_tool_result': {
      const { content } = block;
      if (content.type === 'bash_code_execution_tool_result_error') {
        return outcome(failure(content.error_code));
      }
      return outcome(
        {
          ...NO_RESULT,
          output: printed(content.stdout, content.stderr),
          exitCode: content.return_code,
        },
        content.content.map((file) => file.file_id),
      );
    }
    case 'code_execution_tool_result': {
      const { content } = block;
      if (content.type === 'code_execution_tool_result_error') {
        return outcome(failure(content.error_code));
      }
      // Code filtering what Melious found on the web keeps its output to itself.
      if (content.type !== 'code_execution_result') return outcome(NO_RESULT);
      return outcome(
        {
          ...NO_RESULT,
          output: printed(content.stdout, content.stderr),
          exitCode: content.return_code,
        },
        content.content.map((file) => file.file_id),
      );
    }
    case 'text_editor_code_execution_tool_result': {
      const { content } = block;
      switch (content.type) {
        case 'text_editor_code_execution_tool_result_error':
          return outcome(failure(content.error_code, content.error_message));
        case 'text_editor_code_execution_view_result':
          return outcome({
            ...NO_RESULT,
            output: content.file_type === 'text' ? shorten(content.content) : null,
          });
        case 'text_editor_code_execution_str_replace_result':
          return outcome({
            ...NO_RESULT,
            output: content.lines ? shorten(content.lines.join('\n')) : null,
          });
        default:
          return outcome(NO_RESULT);
      }
    }
    default:
      return undefined;
  }
}
