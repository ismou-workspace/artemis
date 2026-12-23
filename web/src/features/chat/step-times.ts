import type {
  ArtemisUIMessagePart,
  EffortChoice,
  Preparation,
} from '@ismou-workspace/artemis-contracts';
import { isToolPart, partTiming } from '@ismou-workspace/artemis-contracts';
import type { ActivityPart, Segment } from '@ismou-workspace/artemis-contracts/client';

/** A gap shorter than this between two steps counts in the one before: no row for it. */
const MIN_WAIT_MS = 100;

const timeOf = (instant: string | null | undefined) => (instant ? Date.parse(instant) : undefined);

/** When something of an answer began and ended, and what it took, in milliseconds. */
interface Span {
  startedAt?: number;
  endedAt?: number;
  took?: number;
}

/**
 * When one part was written (a thought, a text) or ran (a tool), and what it took: a tool's time
 * spent waiting behind the other calls of its request is theirs, not its own.
 */
function spanOf(part: ArtemisUIMessagePart): Span {
  const timing = partTiming(part);
  const startedAt = timeOf(timing.startedAt);
  const endedAt = timeOf(timing.endedAt);
  if (startedAt === undefined || endedAt === undefined) return { startedAt, endedAt };
  return { startedAt, endedAt, took: Math.max(0, endedAt - startedAt - (timing.queuedMs ?? 0)) };
}

/** A text of the answer, from its parts: none of its times while one of them goes on. */
function textSpanOf(parts: readonly ArtemisUIMessagePart[]): Span {
  const spans = parts.filter((part) => part.type === 'text' || isToolPart(part)).map(spanOf);
  const starts = spans.flatMap((span) => span.startedAt ?? []);
  const startedAt = starts.length > 0 ? Math.min(...starts) : undefined;
  if (spans.length === 0 || spans.some((span) => span.took === undefined)) return { startedAt };
  return {
    startedAt,
    endedAt: Math.max(...spans.map((span) => span.endedAt ?? 0)),
    took: spans.reduce((sum, span) => sum + (span.took ?? 0), 0),
  };
}

/** One row of the timeline. `at` counts from the message sent; `took` is what it lasted. */
export type TimelineRow = { key: string; at?: number; took?: number } & (
  | { kind: 'wait' }
  | { kind: 'preparation'; computer: boolean }
  /** `beside`: chosen while the row before ran: what it took is not in the sum. */
  | { kind: 'effort'; level: EffortChoice['level']; beside?: boolean }
  | { kind: 'text'; text: string }
  | { kind: 'steer'; text: string }
  | { kind: 'step'; part: ActivityPart }
);

/**
 * The answer's segments as the rows of a timeline, in order. Every moment between the message and
 * the last row is counted once: what no step took is a `wait` row (or, when too short to show,
 * counts in the step before), so each row begins at the sum of what the ones before took. Two
 * things run beside the steps, out of that sum: the level of reasoning, chosen while the context
 * is read, and a message the person sent meanwhile, whose `took` is how long it waited.
 */
export function timelineOf(
  segments: readonly Segment[],
  parts: readonly ArtemisUIMessagePart[],
  sentAt: string | undefined,
  { preparation, effort }: { preparation?: Preparation; effort?: EffortChoice } = {},
): TimelineRow[] {
  const origin = timeOf(sentAt);
  const rows: TimelineRow[] = [];
  // Counted up to here.
  let until = origin;
  let previous: TimelineRow | undefined;
  const since = (instant: number | undefined) =>
    origin === undefined || instant === undefined ? undefined : Math.max(0, instant - origin);

  const add = (row: TimelineRow, { startedAt, endedAt, took }: Span) => {
    if (until !== undefined && startedAt !== undefined && startedAt > until) {
      const gap = startedAt - until;
      if (previous?.took !== undefined && gap < MIN_WAIT_MS) previous.took += gap;
      else rows.push({ kind: 'wait', key: `wait-${row.key}`, at: since(until), took: gap });
    }
    const added = { ...row, at: since(startedAt), took };
    rows.push(added);
    previous = added;
    const reached = endedAt ?? startedAt;
    if (reached !== undefined) until = Math.max(until ?? reached, reached);
  };

  // What happens before the model is asked, in order.
  const spanBetween = ({ startedAt, endedAt }: { startedAt: string; endedAt: string }): Span => {
    const from = Date.parse(startedAt);
    const to = Date.parse(endedAt);
    return { startedAt: from, endedAt: to, took: Math.max(0, to - from) };
  };
  if (preparation) {
    const { computer } = preparation;
    add({ kind: 'preparation', key: 'preparation', computer }, spanBetween(preparation));
  }
  if (effort) {
    const row = { kind: 'effort', key: 'effort', level: effort.level } as const;
    const { startedAt, took } = spanBetween(effort);
    // Chosen while the context was read: a row beside it. What it takes past the context's end
    // is a wait of the next step.
    if (preparation && until !== undefined && startedAt !== undefined && startedAt < until) {
      rows.push({ ...row, beside: true, at: since(startedAt), took });
    } else {
      add(row, spanBetween(effort));
    }
  }

  segments.forEach((segment, position) => {
    if (segment.kind === 'text') {
      const end = segments[position + 1]?.start;
      add(
        { kind: 'text', key: `text-${segment.start}`, text: segment.text },
        textSpanOf(parts.slice(segment.start, end)),
      );
    } else if (segment.kind === 'steer') {
      const sent = Date.parse(segment.data.at);
      rows.push({
        kind: 'steer',
        key: `steer-${segment.start}`,
        text: segment.data.text,
        at: since(sent),
        took: until !== undefined && until > sent ? until - sent : undefined,
      });
    } else {
      segment.parts.forEach((part, index) => {
        // Thoughts have no id: their place in the answer is theirs for good.
        const key = part.type === 'reasoning' ? `${segment.start}:${index}` : part.toolCallId;
        add({ kind: 'step', key, part }, spanOf(part));
      });
    }
  });
  return rows;
}
