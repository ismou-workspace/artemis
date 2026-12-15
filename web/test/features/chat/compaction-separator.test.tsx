import type { CompactionGroup } from '@ismou-workspace/artemis-contracts';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CompactionSeparator } from '../../../src/features/chat/compaction-separator';

afterEach(() => {
  cleanup();
});

const GROUP: CompactionGroup = {
  id: 's-ab23c',
  endMessageId: 'answer-6',
  firstTurn: 1,
  lastTurn: 6,
  small: 'The engines were compared.',
  detailed: 'The detailed account of the span.',
  keywords: ['engines', 'cost'],
  ledger: [{ turn: 2, tool: 'web_search', input: 'engines', outcome: 'done' }],
  model: 'glm-5.3-flash',
  inputTokens: 40000,
  outputTokens: 900,
  createdAt: new Date(0).toISOString(),
};

describe('the separator of a compacted span', () => {
  it('shows the turns the span covers', () => {
    render(<CompactionSeparator group={GROUP} />);

    expect(screen.getByText('Turns 1 to 6 compacted')).toBeTruthy();
  });

  it('opens the details of the span from its right-click menu', () => {
    render(<CompactionSeparator group={GROUP} />);

    fireEvent.contextMenu(screen.getByText('Turns 1 to 6 compacted'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Details' }));

    expect(screen.getByText('Compacted span')).toBeTruthy();
    expect(screen.getByText('glm-5.3-flash')).toBeTruthy();
    expect(screen.getByText('The detailed account of the span.')).toBeTruthy();
    expect(screen.getByText('2 · web_search')).toBeTruthy();
  });
});
