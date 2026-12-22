import type { ContentBlock } from '@anthropic-ai/sdk/resources/messages';
import { attachmentPath } from '../sandbox/sandbox.service';
import type { Turn } from './compaction-policy';

/** How much of a tool result the summarizer reads: the rest is dropped, its size said. */
export const SUMMARY_RESULT_CHARACTERS = 2_000;
/** How much of a tool result `read_turns` gives back: the verbatim text, bounded. */
export const READ_RESULT_CHARACTERS = 8_000;

function textOf(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part: unknown) =>
        typeof part === 'object' && part !== null && 'text' in part && typeof part.text === 'string'
          ? part.text
          : JSON.stringify(part),
      )
      .join('\n');
  }
  return JSON.stringify(content ?? '');
}

function bounded(text: string, length: number): string {
  if (text.length <= length) return text;
  return `${text.slice(0, length)}… [cut: ${text.length - length} more characters]`;
}

/**
 * One turn as text, for the summarizer or for `read_turns`: the system context its person message
 * was sent with (the stored text, word for word), the message, then the answer's text and tool calls
 * with what each returned. Attachments are named only.
 */
export function renderTurn(turn: Turn, ordinal: number, resultLength: number): string {
  const { person, answer } = turn;
  const lines: string[] = [`<turn n="${ordinal}" id="${person.id}" answer="${answer.id}">`];
  if (person.content.context) lines.push(person.content.context);
  lines.push('<person_message>');
  for (const attachment of person.content.attachments) {
    const path = person.content.sent?.computer
      ? ` path="${attachmentPath(attachment.name, attachment.fileId)}"`
      : '';
    lines.push(`<attachment name="${attachment.name}"${path}/>`);
  }
  lines.push(person.content.text, '</person_message>', '<answer>');
  for (const step of answer.content.steps) {
    const results = new Map(step.results.map((result) => [result.tool_use_id, result.content]));
    for (const block of step.blocks as ContentBlock[]) {
      if (block.type === 'text') {
        if (block.text) lines.push(block.text);
      } else if (block.type === 'tool_use' || block.type === 'server_tool_use') {
        const output = results.has(block.id)
          ? results.get(block.id)
          : step.outputs[block.id]?.output;
        const shown = output === undefined ? '' : bounded(textOf(output), resultLength);
        lines.push(
          `<tool name="${block.name}" input="${bounded(JSON.stringify(block.input ?? {}), 1_000)}">${shown}</tool>`,
        );
      }
    }
    // What the person sent while the answer went on, where it joined it.
    for (const steer of step.steers ?? []) {
      lines.push('<steer>', steer.text, '</steer>');
    }
  }
  lines.push('</answer>', '</turn>');
  return lines.join('\n');
}

/** The turns of a chunk as one text, the summarizer's input, in order. */
export function renderTurns(turns: readonly Turn[], firstTurn: number): string {
  return turns
    .map((turn, offset) => renderTurn(turn, firstTurn + offset, SUMMARY_RESULT_CHARACTERS))
    .join('\n\n');
}
