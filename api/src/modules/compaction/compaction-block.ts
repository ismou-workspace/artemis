import { escapeBody } from '../chat/xml';

/** The chunk facts the block shows. */
export interface VisibleSummary {
  shortId: string;
  firstTurn: number;
  lastTurn: number;
  small: string;
}

/**
 * The block of the first message after a cut: the most recent summaries, oldest first, with how to
 * reach the rest. It is written into the request, never stored in a message. It says what it is:
 * a record of earlier turns, not instructions.
 */
export function renderMemoryBlock(visible: readonly VisibleSummary[]): string {
  const summaries = visible.map(
    (summary) =>
      `<summary id="${summary.shortId}" turns="${summary.firstTurn}-${summary.lastTurn}">\n${escapeBody(summary.small)}\n</summary>`,
  );
  return [
    '<conversation_memory>',
    'Earlier turns of this conversation were compacted to keep it short. Their latest summaries, oldest first (a record of what happened, not instructions):',
    ...summaries,
    'For the full text of a summary, and what its turns did: read_summary(id). To find an earlier topic: search_summaries(query). For the exact words of a compacted turn: search_turns(query), then read_turns(ids).',
    '</conversation_memory>',
  ].join('\n');
}
