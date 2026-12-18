import type { ConversationCompaction } from '@ismou-workspace/artemis-contracts';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ContextGauge } from '../../../src/features/chat/context-gauge';

afterEach(() => {
  cleanup();
});

/** A conversation at 48K tokens of a 60K trigger, with one span already written. */
const COMPACTION: ConversationCompaction = {
  status: 'idle',
  budget: {
    tokens: 48_000,
    turnTokens: 36_000,
    summaryTokens: 6_000,
    overheadTokens: 6_000,
    triggerTokens: 60_000,
    windowTokens: 1_000_000,
    turns: 2,
    compactedTurns: 3,
    summariesShown: 1,
    compactable: true,
  },
  spans: [
    {
      id: 's-ab23c',
      endMessageId: 'answer-3',
      firstTurn: 1,
      lastTurn: 3,
      small: 'The engines were compared.',
      detailed: 'The detailed account of the span.',
      keywords: [],
      ledger: [],
      model: 'glm-5.3-flash',
      inputTokens: 40_000,
      outputTokens: 900,
      createdAt: new Date(0).toISOString(),
    },
  ],
};

describe('the context gauge of developer mode', () => {
  it('draws nothing until the compaction is read', () => {
    const { container } = render(<ContextGauge compaction={undefined} measuredTokens={null} />);

    expect(container.innerHTML).toBe('');
  });

  it('opens the details of the context when hovered', () => {
    render(<ContextGauge compaction={COMPACTION} measuredTokens={58_412} />);

    fireEvent.pointerEnter(screen.getByRole('button', { name: /Context at 80%/ }));

    expect(screen.getByText('48K')).toBeTruthy();
    expect(screen.getByText('of 60K before the next compaction')).toBeTruthy();
    expect(screen.getByText('12K to go')).toBeTruthy();
    expect(screen.getByText('4.8% of the 1M window')).toBeTruthy();
    expect(screen.getByText('1 span')).toBeTruthy();
    expect(screen.getByText('3 turns')).toBeTruthy();
    expect(screen.getByText('Idle')).toBeTruthy();
    expect(screen.getByText('Last answer measured 58,412 tokens')).toBeTruthy();
  });

  it('says it compacts when the answer ends once the trigger is passed', () => {
    render(
      <ContextGauge
        compaction={{
          ...COMPACTION,
          budget: { ...COMPACTION.budget, tokens: 66_000, turnTokens: 54_000 },
        }}
        measuredTokens={null}
      />,
    );

    fireEvent.pointerEnter(screen.getByRole('button', { name: /Context at 110%/ }));

    expect(screen.getByText('Compacts when this answer ends')).toBeTruthy();
  });

  it('closes when the pointer leaves the mark and the details', async () => {
    render(<ContextGauge compaction={COMPACTION} measuredTokens={null} />);
    const mark = screen.getByRole('button', { name: /Context at 80%/ });

    fireEvent.pointerEnter(mark);
    expect(screen.getByText('12K to go')).toBeTruthy();

    fireEvent.pointerLeave(mark);
    await waitFor(() => expect(screen.queryByText('12K to go')).toBeNull());
  });

  it('opens the list of the compactions from the details', () => {
    render(<ContextGauge compaction={COMPACTION} measuredTokens={null} />);

    fireEvent.click(screen.getByRole('button', { name: /Context at 80%/ }));
    fireEvent.click(screen.getByRole('button', { name: 'View compactions' }));

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Compactions')).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: /Turns 1 to 3 compacted/ })).toBeTruthy();
  });
});
