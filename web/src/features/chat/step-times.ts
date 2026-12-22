import type { ArtemisUIMessagePart } from '@ismou-workspace/artemis-contracts';
import { isToolPart, partTiming } from '@ismou-workspace/artemis-contracts';

/** When something of an answer began and ended, in milliseconds since the epoch. */
export interface Span {
  startedAt?: number;
  endedAt?: number;
}

const timeOf = (instant: string | null | undefined) => (instant ? Date.parse(instant) : undefined);

/** When one part was written: a thought, a text or a tool. */
export function spanOf(part: ArtemisUIMessagePart): Span {
  const { startedAt, endedAt } = partTiming(part);
  return { startedAt: timeOf(startedAt), endedAt: timeOf(endedAt) };
}

/**
 * When a text of the answer was written, its parts from `start` to `end` (excluded): from the
 * first one begun to the last one ended, none while one of them goes on.
 */
export function textSpanOf(
  parts: readonly ArtemisUIMessagePart[],
  start: number,
  end = parts.length,
): Span {
  const spans = parts
    .slice(start, end)
    .filter((part) => part.type === 'text' || isToolPart(part))
    .map(spanOf);
  const starts = spans.flatMap((span) => span.startedAt ?? []);
  const ends = spans.flatMap((span) => span.endedAt ?? []);
  return {
    startedAt: starts.length > 0 ? Math.min(...starts) : undefined,
    endedAt: ends.length > 0 && ends.length === spans.length ? Math.max(...ends) : undefined,
  };
}
