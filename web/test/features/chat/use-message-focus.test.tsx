import type { Conversation } from '@ismou-workspace/artemis-contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import type * as React from 'react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { selectBranch } from '../../../src/api/conversations.api';
import { useMessageFocus } from '../../../src/features/chat/use-message-focus';

vi.mock('../../../src/api/conversations.api', () => ({
  selectBranch: vi.fn(() => new Promise(() => {})),
}));

afterEach(() => {
  cleanup();
  document.body.replaceChildren();
  vi.mocked(selectBranch).mockClear();
});

const conversation = {
  id: 'roses',
  messages: [{ id: 'question' }, { id: 'answer' }],
} as unknown as Conversation;

function renderFocus(path: string, running = false) {
  const queryClient = new QueryClient();
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter>
    </QueryClientProvider>
  );
  return renderHook(
    () => ({ focused: useMessageFocus(conversation, running), location: useLocation() }),
    { wrapper },
  );
}

describe('a conversation opened at a message', () => {
  it('scrolls to the message and marks it, then forgets the address', async () => {
    const element = document.createElement('article');
    element.setAttribute('data-message-id', 'answer');
    element.scrollIntoView = vi.fn();
    document.body.append(element);

    const { result } = renderFocus('/conversations/roses?message=answer');

    await waitFor(() => expect(result.current.focused).toBe('answer'));
    expect(result.current.location.search).toBe('');
    await waitFor(() => expect(element.scrollIntoView).toHaveBeenCalledWith({ block: 'center' }));
  });

  it('shows the version holding a message of another one', async () => {
    renderFocus('/conversations/roses?message=elsewhere');

    await waitFor(() => expect(selectBranch).toHaveBeenCalledWith('roses', 'elsewhere'));
  });

  it('opens the conversation as it is while an answer is written', async () => {
    const { result } = renderFocus('/conversations/roses?message=elsewhere', true);

    await waitFor(() => expect(result.current.location.search).toBe(''));
    expect(selectBranch).not.toHaveBeenCalled();
    expect(result.current.focused).toBeUndefined();
  });
});
