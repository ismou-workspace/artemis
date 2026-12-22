import type {
  ContentBlockParam,
  MessageParam,
  ToolResultBlockParam,
} from '@anthropic-ai/sdk/resources/messages';
import type { ModelMessage, ToolResultPart } from 'ai';
import { webResultOutput } from './web-blocks';

type Part<T extends ModelMessage['role']> = Extract<ModelMessage, { role: T }>['content'] extends
  | string
  | (infer P)[]
  ? P
  : never;

/**
 * Whether reasoning blocks (with the signature that proves them) are given back to the model.
 * Only Anthropic-protocol models check them; the others read answers, not another's thoughts.
 */
export interface MessageStyle {
  reasoning: boolean;
  /** Calls the provider ran itself go back to it, with their results. */
  hosted: boolean;
}

type Output = ToolResultPart['output'];
type Shown = Extract<Output, { type: 'content' }>['value'][number];

/** What a tool gave back: text, and the pictures it showed. */
function outputOf(block: ToolResultBlockParam): Output {
  const parts: readonly {
    type: string;
    text?: string;
    source?: { type: string; media_type?: string; data?: string };
  }[] =
    typeof block.content === 'string'
      ? [{ type: 'text', text: block.content }]
      : ((block.content ?? []) as unknown as typeof parts);
  const text = parts.flatMap((part) => (part.type === 'text' ? [part.text ?? ''] : [])).join('\n');
  if (block.is_error) return { type: 'error-text', value: text };
  const shown: Shown[] = [];
  for (const part of parts) {
    if (part.type === 'text') shown.push({ type: 'text', text: part.text ?? '' });
    else if (part.type === 'image' && part.source?.type === 'base64') {
      shown.push({
        type: 'file',
        mediaType: part.source.media_type ?? 'image/png',
        data: { type: 'data', data: part.source.data ?? '' },
      });
    }
  }
  return shown.some((part) => part.type !== 'text')
    ? { type: 'content', value: shown }
    : { type: 'text', value: text };
}

/**
 * A conversation as the AI SDK takes it, from the blocks Artemis stores (the Messages protocol's
 * shape). Calls the provider ran itself go back with their results, in the assistant's turn, to
 * a provider that reads them (Claude).
 */
export function modelMessagesOf(
  history: readonly MessageParam[],
  { reasoning, hosted }: MessageStyle,
): ModelMessage[] {
  const messages: ModelMessage[] = [];
  const toolNames = new Map<string, string>();

  for (const { role, content } of history) {
    const blocks: readonly ContentBlockParam[] =
      typeof content === 'string' ? [{ type: 'text', text: content }] : content;

    if (role === 'assistant') {
      const parts: Part<'assistant'>[] = [];
      for (const block of blocks) {
        if (block.type === 'text') {
          if (block.text !== '') parts.push({ type: 'text', text: block.text });
        } else if (block.type === 'thinking' && reasoning) {
          parts.push({
            type: 'reasoning',
            text: block.thinking,
            providerOptions: { anthropic: { signature: block.signature } },
          });
        } else if (block.type === 'redacted_thinking' && reasoning) {
          parts.push({
            type: 'reasoning',
            text: '',
            providerOptions: { anthropic: { redactedData: block.data } },
          });
        } else if (block.type === 'tool_use' || (block.type === 'server_tool_use' && hosted)) {
          toolNames.set(block.id, block.name);
          parts.push({
            type: 'tool-call',
            toolCallId: block.id,
            toolName: block.name,
            input: block.input,
            ...(block.type === 'server_tool_use' && { providerExecuted: true }),
          });
        } else if (
          hosted &&
          (block.type === 'web_search_tool_result' || block.type === 'web_fetch_tool_result')
        ) {
          parts.push({
            type: 'tool-result',
            toolCallId: block.tool_use_id,
            toolName: toolNames.get(block.tool_use_id) ?? 'web_search',
            output: webResultOutput(block),
          });
        }
      }
      if (parts.length > 0) messages.push({ role: 'assistant', content: parts });
      continue;
    }

    const results: Part<'tool'>[] = [];
    const others: Part<'user'>[] = [];
    for (const block of blocks) {
      if (block.type === 'tool_result') {
        results.push({
          type: 'tool-result',
          toolCallId: block.tool_use_id,
          toolName: toolNames.get(block.tool_use_id) ?? 'unknown',
          output: outputOf(block),
        });
      } else if (block.type === 'text') {
        others.push({ type: 'text', text: block.text });
      } else if (block.type === 'image' && block.source.type === 'base64') {
        others.push({
          type: 'image',
          image: block.source.data,
          mediaType: block.source.media_type,
        });
      }
    }
    if (results.length > 0) messages.push({ role: 'tool', content: results });
    if (others.length > 0) messages.push({ role: 'user', content: others });
  }
  return messages;
}
