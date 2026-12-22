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
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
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
  it('lists them in a dialog titled Steps, each thought with its length', () => {
    vi.setSystemTime(START + 600_000);
    render(
      <StepsDialog
        open
        onOpenChange={() => {}}
        segments={[steps(thought(1, 5), search(5, 92))]}
        sources={noSources}
        files={noFiles}
        active={false}
      />,
    );

    const dialog = screen.getByRole('dialog', { name: 'Steps' });
    expect(within(dialog).getByText('Thought for 4s')).toBeTruthy();
    expect(within(dialog).getByText('Searched “Analytical Engine”')).toBeTruthy();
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
        sources={noSources}
        files={noFiles}
        active={false}
      />,
    );

    const dialog = screen.getByRole('dialog', { name: 'Steps' });
    const order = Array.from(
      dialog.querySelectorAll(
        '[data-slot="chat-activity-step"], [data-slot="chat-reply"], [data-slot="chat-bubble"]',
      ),
    ).map((element) => element.textContent);
    expect(order).toEqual([
      expect.stringContaining('Which engine?'),
      'Looking it up.',
      expect.stringContaining('Searched “Analytical Engine”'),
      'And the roses',
      expect.stringContaining('Which engine?'),
      'Here is the answer.',
    ]);
  });

  it('shows nothing while closed', () => {
    render(
      <StepsDialog
        open={false}
        onOpenChange={() => {}}
        segments={[steps(search(1, 2))]}
        sources={noSources}
        files={noFiles}
        active={false}
      />,
    );

    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
