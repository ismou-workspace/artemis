import { APIError } from '@anthropic-ai/sdk';
import type {
  Message as ClaudeMessage,
  ContentBlock,
  Usage,
} from '@anthropic-ai/sdk/resources/messages';
import type { AnswerStep, BlockTime } from '../conversations/message-content';
import { NO_RESULT } from './server-tool-results';

/*
 * What an answer keeps of Claude's blocks, and how Claude's API failing is read: helpers of the
 * answer writer, without state.
 */

const STOPPED_TOOL_ERROR = 'The answer was stopped before this tool ran.';

/** Waits for `promise`, unless `signal` aborts first. */
export function untilAborted<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    const abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

/** What Claude's API refused, as people are told it. */
export function claudeError(error: APIError): string {
  switch (error.status) {
    case 401:
    case 403:
      return "Claude refused Artemis's key: an administrator checks it in Artemis's settings.";
    case 413:
      return 'This conversation, with its files, is too large for Claude.';
    case 429:
    case 529:
      return 'Claude is busy: try again in a moment.';
    default:
      return `Claude could not answer (error ${error.status ?? 'unknown'}).`;
  }
}

/** How long a request's prompt was, in tokens: what Claude read fresh, from its cache, and into it. */
export function promptTokensOf(usage: Usage): number {
  return (
    usage.input_tokens +
    (usage.cache_read_input_tokens ?? 0) +
    (usage.cache_creation_input_tokens ?? 0)
  );
}

/**
 * Whether Claude refused the conversation's container: it expired (30 days at most), and a
 * request without it gets a new one.
 */
export function containerRefused(error: unknown): boolean {
  return (
    error instanceof APIError &&
    (error.status === 400 || error.status === 404) &&
    /container/i.test(error.message)
  );
}

/**
 * Whether Claude refused the skills of the conversation's container (one its key can't reach any
 * more): a request without them goes on.
 */
export function skillsRefused(error: unknown): boolean {
  return (
    error instanceof APIError &&
    (error.status === 400 || error.status === 404) &&
    /skill/i.test(error.message)
  );
}

/** Blocks Claude wrote, each beside the time it was written (`times[i]` is `blocks[i]`'s). */
export interface TimedBlocks {
  blocks: ContentBlock[];
  times: (BlockTime | null)[];
}

/** The blocks of a request that pass `keep`, with their times. */
export function timedBlocks(
  blocks: readonly ContentBlock[],
  times: readonly (BlockTime | null | undefined)[],
  keep: (block: ContentBlock, index: number) => boolean = () => true,
): TimedBlocks {
  const kept: TimedBlocks = { blocks: [], times: [] };
  blocks.forEach((block, index) => {
    if (!keep(block, index)) return;
    kept.blocks.push(block);
    kept.times.push(times[index] ?? null);
  });
  return kept;
}

/**
 * What can be given to Claude again of blocks cut short: a call of one of its own tools only
 * with its result, and no reasoning that led to nothing (the answer stopped right after it).
 */
export function answerable({ blocks, times }: TimedBlocks): TimedBlocks {
  const answered = new Set(
    blocks.flatMap((block) => ('tool_use_id' in block ? [block.tool_use_id] : [])),
  );
  const kept = timedBlocks(
    blocks,
    times,
    (block) => block.type !== 'server_tool_use' || answered.has(block.id),
  );
  let end = kept.blocks.length;
  while (end > 0 && ['thinking', 'redacted_thinking'].includes(kept.blocks[end - 1]?.type ?? '')) {
    end--;
  }
  return { blocks: kept.blocks.slice(0, end), times: kept.times.slice(0, end) };
}

/** The blocks worth keeping of a request cut short: whole ones, and the text written so far. */
export function keptBlocks(
  message: ClaudeMessage | undefined,
  completed: ReadonlySet<number>,
  times: readonly (BlockTime | null)[],
): TimedBlocks {
  return answerable(
    timedBlocks(message?.content ?? [], times, (block, index) =>
      block.type === 'text' ? block.text !== '' : completed.has(index),
    ),
  );
}

/** The step of a request cut short, its calls of Artemis's tools answered as never run. */
export function interruptedStep(
  { blocks, times }: TimedBlocks,
  done: Partial<AnswerStep> = {},
): AnswerStep | undefined {
  if (blocks.length === 0) return undefined;
  const results = [...(done.results ?? [])];
  const uploads = done.uploads ?? [];
  const outputs = { ...done.outputs };
  for (const block of blocks) {
    if (block.type !== 'tool_use' || results.some((result) => result.tool_use_id === block.id)) {
      continue;
    }
    results.push({
      type: 'tool_result',
      tool_use_id: block.id,
      content: STOPPED_TOOL_ERROR,
      is_error: true,
    });
    outputs[block.id] = { ...NO_RESULT, error: STOPPED_TOOL_ERROR };
  }
  return { blocks, results, outputs, times, ...(uploads.length > 0 ? { uploads } : {}) };
}

/** The text a delta adds to the part it belongs to, if it is text (or reasoning). */
export function deltaText(delta: {
  type: string;
  text?: string;
  thinking?: string;
}): string | undefined {
  if (delta.type === 'text_delta') return delta.text;
  if (delta.type === 'thinking_delta') return delta.thinking;
  return undefined;
}
