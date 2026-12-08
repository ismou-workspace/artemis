import { ARTEMIS_METADATA_KEY } from '@ismou-workspace/artemis-contracts';
import type { ActivityPart } from '@ismou-workspace/artemis-contracts/client';
import { createQueryClient } from '@ismou-workspace/web-kit';
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render as renderPage, screen } from '@testing-library/react';
import type * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AnswerActivity } from '../../../src/features/chat/answer-activity';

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

const line = () => screen.getByRole('button').textContent;
const current = () => document.querySelector('[data-slot="chat-activity-current"]')?.textContent;

describe('the activity of an answer', () => {
  it('counts the time it takes, telling what it is doing meanwhile', () => {
    vi.setSystemTime(START + 12_000);
    render(<AnswerActivity parts={[thought(1, 4), search(4, null)]} active startedAt={at(0)} />);

    expect(line()).toBe('Working 12s');
    expect(current()).toBe('Searched “Analytical Engine”');
  });

  it('counts a thought as it goes on', () => {
    vi.setSystemTime(START + 7_000);
    render(<AnswerActivity parts={[thought(4, null)]} active startedAt={at(0)} />);

    expect(line()).toBe('Working 7s');
    expect(current()).toBe('Thinking 3s');
  });

  it('says how long it worked once done, and how long each thought took', () => {
    vi.setSystemTime(START + 600_000);
    render(
      <AnswerActivity parts={[thought(1, 5), search(5, 92)]} active={false} startedAt={at(0)} />,
    );

    expect(line()).toBe('Worked for 1m 32s');
    expect(current()).toBeUndefined();
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByText('Thought for 4s')).toBeTruthy();
  });

  it('tells a lone thought by its own length', () => {
    render(<AnswerActivity parts={[thought(2, 2.4)]} active={false} />);

    expect(line()).toBe('Thought for less than a second');
  });
});
