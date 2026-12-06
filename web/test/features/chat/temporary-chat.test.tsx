import { KEEP_ALIVE_INTERVAL_MS } from '@ismou-workspace/artemis-contracts';
import { cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { keepConversationAlive } from '../../../src/api/conversations.api';
import {
  TemporaryChatNote,
  TemporaryChatSelect,
  useKeepAlive,
} from '../../../src/features/chat/temporary-chat';

vi.mock('../../../src/api/conversations.api', () => ({
  keepConversationAlive: vi.fn(() => Promise.resolve()),
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.mocked(keepConversationAlive).mockClear();
});

const ANONYMOUS = 'Artemis knows nothing about you here.';

describe('the temporary chat choice', () => {
  it('offers to keep the conversation, or to make it temporary with or without what Artemis knows', () => {
    const onModeChange = vi.fn();
    render(<TemporaryChatSelect mode={undefined} onModeChange={onModeChange} />);

    fireEvent.keyDown(screen.getByRole('button', { name: /Temporary chat/ }), { key: 'Enter' });
    const options = screen.getAllByRole('menuitemradio');
    expect(options.map((option) => option.textContent)).toEqual([
      'Off',
      expect.stringContaining('Personalized'),
      expect.stringContaining('Not personalized'),
    ]);
    expect(options[0]?.getAttribute('aria-checked')).toBe('true');
    expect(
      within(options[2] as HTMLElement).getByText('Artemis knows nothing about you'),
    ).toBeTruthy();

    fireEvent.click(options[2] as HTMLElement);
    expect(onModeChange).toHaveBeenCalledWith('unpersonalized');
  });

  it('turns it off', () => {
    const onModeChange = vi.fn();
    render(<TemporaryChatSelect mode="personalized" onModeChange={onModeChange} />);

    const button = screen.getByRole('button', { name: /Temporary chat/ });
    expect(button.textContent).toContain('Personalized');
    fireEvent.keyDown(button, { key: 'Enter' });
    fireEvent.click(screen.getAllByRole('menuitemradio')[0] as HTMLElement);
    expect(onModeChange).toHaveBeenCalledWith(undefined);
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
