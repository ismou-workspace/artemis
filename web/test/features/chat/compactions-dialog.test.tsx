import type { CompactionGroup } from '@ismou-workspace/artemis-contracts';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CompactionsDialog } from '../../../src/features/chat/compactions-dialog';

afterEach(() => {
  cleanup();
});

const span = (id: string, firstTurn: number, lastTurn: number): CompactionGroup => ({
  id,
  endMessageId: `answer-${lastTurn}`,
  firstTurn,
  lastTurn,
  small: `Short summary of ${id}.`,
  detailed: `Detailed account of ${id}.`,
  keywords: ['engines'],
  ledger: [],
  model: 'glm-5.3-flash',
  inputTokens: 40_000,
  outputTokens: 900,
  createdAt: new Date(0).toISOString(),
});

const SPANS = [span('s-aaaaa', 1, 3), span('s-bbbbb', 4, 6)];

describe('the list of compacted spans', () => {
  it('shows the latest span first, whole', () => {
    render(<CompactionsDialog spans={SPANS} open onOpenChange={() => {}} />);
    const dialog = screen.getByRole('dialog');

    expect(within(dialog).getByRole('button', { name: /Turns 4 to 6 compacted/ })).toBeTruthy();
    expect(within(dialog).getByText('Detailed account of s-bbbbb.')).toBeTruthy();
    expect(within(dialog).queryByText('Detailed account of s-aaaaa.')).toBeNull();
  });

  it('switches the span shown and its view', () => {
    render(<CompactionsDialog spans={SPANS} open onOpenChange={() => {}} />);
    const dialog = screen.getByRole('dialog');

    fireEvent.click(within(dialog).getByRole('button', { name: /Turns 1 to 3 compacted/ }));
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Short' }));
    expect(within(dialog).getByText('Short summary of s-aaaaa.')).toBeTruthy();
    expect(within(dialog).queryByText('Detailed account of s-aaaaa.')).toBeNull();

    fireEvent.click(within(dialog).getByRole('radio', { name: 'Detailed' }));
    expect(within(dialog).getByText('Detailed account of s-aaaaa.')).toBeTruthy();
    expect(within(dialog).queryByText('Short summary of s-aaaaa.')).toBeNull();
  });

  it('says there is no compaction yet when the conversation has none', () => {
    render(<CompactionsDialog spans={[]} open onOpenChange={() => {}} />);

    expect(screen.getByText('No compaction yet.')).toBeTruthy();
  });
});
