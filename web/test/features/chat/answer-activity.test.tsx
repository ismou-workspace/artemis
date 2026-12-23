import { ARTEMIS_METADATA_KEY } from '@ismou-workspace/artemis-contracts';
import type { ActivityPart, Segment } from '@ismou-workspace/artemis-contracts/client';
import { createQueryClient } from '@ismou-workspace/web-kit';
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render as renderPage, screen, within } from '@testing-library/react';
import type * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StepsDialog } from '../../../src/features/chat/answer-activity';

/** Steps reaching entities read the types: the page holds a query client. */
const render = (element: React.ReactElement) =>
  renderPage(<QueryClientProvider client={createQueryClient()}>{element}</QueryClientProvider>);

const START = Date.parse('2026-12-06T10:00:00.000Z');

/** The instant `seconds` after the answer's start. */
const at = (seconds: number) => new Date(START + seconds * 1000).toISOString();

/** When a part was written, as its provider metadata says. */
const timing = (from: number | null, to: number | null) => ({
  [ARTEMIS_METADATA_KEY]: {
    startedAt: from === null ? null : at(from),
    endedAt: to === null ? null : at(to),
  },
});

const thought = (from: number, to: number | null): ActivityPart => ({
  type: 'reasoning',
  text: 'Which engine?',
  state: to === null ? 'streaming' : 'done',
  providerMetadata: timing(from, to),
});

const search = (from: number, to: number | null): ActivityPart => {
  const call = {
    type: 'tool-web_search',
    toolCallId: `srvtoolu_${from}`,
    input: { query: 'Analytical Engine' },
    providerExecuted: true,
    callProviderMetadata: timing(from, null),
  } as const;
  if (to === null) return { ...call, state: 'input-available' };
  return {
    ...call,
    state: 'output-available',
    output: { output: null, exitCode: null, sources: [], files: [], error: null },
    resultProviderMetadata: timing(null, to),
  };
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** A run of steps, as the answer's segments hold them. */
const steps = (...parts: ActivityPart[]): Segment => ({ kind: 'activity', start: 0, parts });

const noSources = new Map();
const noFiles = new Map();

describe('the steps of an answer', () => {
  it('lists them in a dialog titled Steps, each with when it began and what it took', () => {
    vi.setSystemTime(START + 600_000);
    render(
      <StepsDialog
        open
        onOpenChange={() => {}}
        segments={[steps(thought(1, 5), search(5, 92))]}
        parts={[]}
        sentAt={at(0)}
        sources={noSources}
        files={noFiles}
        active={false}
      />,
    );

    const dialog = screen.getByRole('dialog', { name: 'Steps' });
    const rows = within(dialog).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('0 msWaiting1,000 ms'),
      expect.stringContaining('1,000 msThought4,000 ms'),
      expect.stringContaining('5,000 msSearched “Analytical Engine”87,000 ms'),
    ]);
  });

  it('shows the texts and what was sent meanwhile between the steps, in order', () => {
    render(
      <StepsDialog
        open
        onOpenChange={() => {}}
        segments={[
          steps(thought(1, 5)),
          { kind: 'text', start: 1, text: 'Looking it up.' },
          steps(search(5, 92)),
          {
            kind: 'steer',
            start: 2,
            data: {
              id: 'steer-1',
              text: 'And the roses',
              fileIds: [],
              entities: [],
              at: '2026-12-06T10:00:10.000Z',
            },
          },
          steps(thought(10, 12)),
          { kind: 'text', start: 3, text: 'Here is the answer.' },
        ]}
        parts={[]}
        sentAt={at(0)}
        sources={noSources}
        files={noFiles}
        active={false}
      />,
    );

    const dialog = screen.getByRole('dialog', { name: 'Steps' });
    // Sent 10s in, taken once the search under way had ended, 92s in.
    expect(within(dialog).getByText('waited 82,000 ms')).toBeTruthy();
    const order = within(dialog)
      .getAllByRole('listitem')
      .map((step) => step.textContent)
      .filter((text) => !text?.includes('Waiting'));
    expect(order).toEqual(
      [
        'Which engine?',
        'Looking it up.',
        'Searched “Analytical Engine”',
        'And the roses',
        'Which engine?',
        'Here is the answer.',
      ].map((text) => expect.stringContaining(text)),
    );
  });

  it('counts every moment once: what a call waited behind another is not its own', () => {
    const first = search(1, 6);
    // Written from 2s to 3s while the first one waited to run; it ran once that one ended, at 6s.
    const second = search(2, 9);
    if (second.type !== 'reasoning' && second.state === 'output-available') {
      second.resultProviderMetadata = {
        [ARTEMIS_METADATA_KEY]: { startedAt: null, endedAt: at(9), queuedMs: 3000 },
      };
    }
    // The first one's own writing took 1s, then it waited 1s for the second one to be written.
    if (first.type !== 'reasoning' && first.state === 'output-available') {
      first.resultProviderMetadata = {
        [ARTEMIS_METADATA_KEY]: { startedAt: null, endedAt: at(6), queuedMs: 1000 },
      };
    }
    render(
      <StepsDialog
        open
        onOpenChange={() => {}}
        segments={[steps(first, second, thought(12, 13))]}
        parts={[]}
        sentAt={at(1)}
        sources={noSources}
        files={noFiles}
        active={false}
      />,
    );

    const rows = within(screen.getByRole('dialog')).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('0 msSearched “Analytical Engine”4,000 ms'),
      expect.stringContaining('1,000 msSearched “Analytical Engine”4,000 ms'),
      expect.stringContaining('8,000 msWaiting3,000 ms'),
      expect.stringContaining('11,000 msThought1,000 ms'),
    ]);
  });

  it('starts with what was read, then what the decision model chose, and what each took', () => {
    render(
      <StepsDialog
        open
        onOpenChange={() => {}}
        segments={[steps(thought(3, 4))]}
        parts={[]}
        sentAt={at(0)}
        preparation={{ computer: true, startedAt: at(0), endedAt: at(1) }}
        effort={{ level: 'low', startedAt: at(1), endedAt: at(2) }}
        sources={noSources}
        files={noFiles}
        active={false}
      />,
    );

    const rows = within(screen.getByRole('dialog')).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('0 msRead memory, skills and context1,000 ms'),
      expect.stringContaining('1,000 msJev chose the reasoning: Low1,000 ms'),
      expect.stringContaining('2,000 msWaiting1,000 ms'),
      expect.stringContaining('3,000 msThought1,000 ms'),
    ]);
  });

  it('keeps out of the sum the level chosen while the context was read', () => {
    render(
      <StepsDialog
        open
        onOpenChange={() => {}}
        segments={[steps(thought(3, 4))]}
        parts={[]}
        sentAt={at(0)}
        preparation={{ computer: true, startedAt: at(0), endedAt: at(2) }}
        effort={{ level: 'low', startedAt: at(0), endedAt: at(1) }}
        sources={noSources}
        files={noFiles}
        active={false}
      />,
    );

    const rows = within(screen.getByRole('dialog')).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('0 msRead memory, skills and context2,000 ms'),
      expect.stringContaining('0 msJev chose the reasoning: Low1,000 ms in parallel'),
      expect.stringContaining('2,000 msWaiting1,000 ms'),
      expect.stringContaining('3,000 msThought1,000 ms'),
    ]);
  });

  it('shows nothing while closed', () => {
    render(
      <StepsDialog
        open={false}
        onOpenChange={() => {}}
        segments={[steps(search(1, 2))]}
        parts={[]}
        sources={noSources}
        files={noFiles}
        active={false}
      />,
    );

    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
