import { stubFetch } from '@ismou-workspace/app-client/testing';
import { ARTEMIS_API_PATHS, type Conversation } from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import type * as React from 'react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useMessageFocus } from '../../../src/features/chat/use-message-focus';

/** The versions asked to be shown: none is ever answered. */
function stubBranches() {
  const asked: unknown[] = [];
  stubFetch({
    [`PUT ${fillPath(ARTEMIS_API_PATHS.branch, { conversationId: 'roses' })}`]: ({ init }) => {
      asked.push(JSON.parse(String(init?.body)));
      return new Promise(() => {});
    },
  });
  return asked;
}

afterEach(() => {
  cleanup();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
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
    const asked = stubBranches();
    renderFocus('/conversations/roses?message=elsewhere');

    await waitFor(() => expect(asked).toEqual([{ messageId: 'elsewhere' }]));
  });

  it('opens the conversation as it is while an answer is written', async () => {
    const asked = stubBranches();
    const { result } = renderFocus('/conversations/roses?message=elsewhere', true);

    await waitFor(() => expect(result.current.location.search).toBe(''));
    expect(asked).toEqual([]);
    expect(result.current.focused).toBeUndefined();
  });
});
