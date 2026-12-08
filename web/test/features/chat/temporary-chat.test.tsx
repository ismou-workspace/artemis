import { KEEP_ALIVE_INTERVAL_MS, type TemporaryMode } from '@ismou-workspace/artemis-contracts';
import { keepConversationAlive } from '@ismou-workspace/artemis-contracts/client';
import { cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  TemporaryChatControls,
  TemporaryChatNote,
  useKeepAlive,
} from '../../../src/features/chat/temporary-chat';

vi.mock('@ismou-workspace/artemis-contracts/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@ismou-workspace/artemis-contracts/client')>()),
  keepConversationAlive: vi.fn(() => Promise.resolve()),
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.mocked(keepConversationAlive).mockClear();
});

const ANONYMOUS = 'Artemis knows nothing about you here.';

function Controls({ onModeChange }: { onModeChange?: (mode: TemporaryMode | undefined) => void }) {
  const [mode, setMode] = useState<TemporaryMode>();
  return (
    <TemporaryChatControls
      mode={mode}
      onModeChange={(next) => {
        setMode(next);
        onModeChange?.(next);
      }}
    />
  );
}

describe('the temporary chat switch', () => {
  it('is one icon button, off at first, with no choice beside it', () => {
    render(<Controls />);

    const toggle = screen.getByRole('button', { name: 'Temporary chat', pressed: false });
    expect(toggle.textContent).toBe('');
    expect(screen.queryByRole('button', { name: /Personalized/ })).toBeNull();
  });

  it('makes the conversation temporary, personalized, then lets the person choose', () => {
    const onModeChange = vi.fn();
    render(<Controls onModeChange={onModeChange} />);

    fireEvent.click(screen.getByRole('button', { name: 'Temporary chat' }));
    expect(onModeChange).toHaveBeenLastCalledWith('personalized');
    expect(screen.getByRole('button', { name: 'Temporary chat', pressed: true })).toBeTruthy();

    fireEvent.keyDown(screen.getByRole('button', { name: /Personalized/ }), { key: 'Enter' });
    const options = screen.getAllByRole('menuitemradio');
    expect(options.map((option) => option.textContent)).toEqual([
      expect.stringContaining('Personalized'),
      expect.stringContaining('Not personalized'),
    ]);
    expect(
      within(options[1] as HTMLElement).getByText('Artemis knows nothing about you'),
    ).toBeTruthy();
    fireEvent.click(options[1] as HTMLElement);
    expect(onModeChange).toHaveBeenLastCalledWith('unpersonalized');
  });

  it('turns it off, and on again as it was', () => {
    const onModeChange = vi.fn();
    render(<Controls onModeChange={onModeChange} />);
    const toggle = () => screen.getByRole('button', { name: 'Temporary chat' });

    fireEvent.click(toggle());
    fireEvent.keyDown(screen.getByRole('button', { name: /Personalized/ }), { key: 'Enter' });
    fireEvent.click(screen.getAllByRole('menuitemradio')[1] as HTMLElement);
    fireEvent.click(toggle());
    expect(onModeChange).toHaveBeenLastCalledWith(undefined);
    expect(screen.queryByRole('button', { name: /personalized/i })).toBeNull();

    fireEvent.click(toggle());
    expect(onModeChange).toHaveBeenLastCalledWith('unpersonalized');
  });
});

describe('the note of a temporary conversation', () => {
  it('says it won’t stay, and that Artemis knows nothing of the person when not personalized', () => {
    render(<TemporaryChatNote mode="personalized" />);
    expect(screen.getByRole('note').textContent).toMatch(/deleted an hour after you leave it/);
    expect(screen.getByRole('note').textContent).not.toContain(ANONYMOUS);
    cleanup();

    render(<TemporaryChatNote mode="unpersonalized" />);
    expect(screen.getByRole('note').textContent).toContain(ANONYMOUS);
  });
});

describe('keeping a temporary conversation', () => {
  it('tells Artemis the page shows it, at once and then regularly, until the page closes', () => {
    vi.useFakeTimers();
    const { unmount } = renderHook(() => useKeepAlive('conversation', true));
    expect(keepConversationAlive).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(KEEP_ALIVE_INTERVAL_MS * 2);
    expect(keepConversationAlive).toHaveBeenCalledTimes(3);
    expect(keepConversationAlive).toHaveBeenCalledWith('conversation');

    unmount();
    vi.advanceTimersByTime(KEEP_ALIVE_INTERVAL_MS);
    expect(keepConversationAlive).toHaveBeenCalledTimes(3);
  });

  it('leaves a kept conversation alone', () => {
    vi.useFakeTimers();
    renderHook(() => useKeepAlive('conversation', false));
    vi.advanceTimersByTime(KEEP_ALIVE_INTERVAL_MS);
    expect(keepConversationAlive).not.toHaveBeenCalled();
  });
});
