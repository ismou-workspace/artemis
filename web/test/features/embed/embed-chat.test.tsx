import { PlatformProvider } from '@ismou-workspace/app-react';
import {
  ARTEMIS_API_PATHS,
  type AssistantMessage,
  type AssistantPart,
  type Conversation,
} from '@ismou-workspace/artemis-contracts';
import { APP_PROTOCOL_PATHS, type AppSessionState } from '@ismou-workspace/contracts';
import { createQueryClient } from '@ismou-workspace/web-kit';
import { stubFetch } from '@ismou-workspace/web-kit/testing';
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EmbedChat } from '../../../src/features/embed/embed-chat';

const ADA = '1f0c6a52-8a39-4c43-9d55-0f6c1b0e2a11';

const SESSION: AppSessionState = {
  status: 'authenticated',
  appId: 'artemis',
  account: {
    id: ADA,
    email: 'ada@example.com',
    name: 'Ada Lovelace',
    avatar: { kind: 'generated', seed: ADA },
  },
  permissions: ['account:read'],
  preferences: { locale: 'en' },
  administrator: false,
  coreUrl: 'http://core.test/',
};

const TIMING = { startedAt: null, endedAt: null };

const text = (value: string): AssistantPart => ({
  ...TIMING,
  kind: 'text',
  text: value,
  sources: [],
});

/** A conversation ending with an answer of these parts, in this state. */
function conversationOf(
  parts: AssistantPart[],
  status: AssistantMessage['status'] = 'complete',
): Conversation {
  const answer = {
    id: `answer-${status}-${parts.length}`,
    parentId: 'person',
    versionIds: [],
    createdAt: new Date(0).toISOString(),
    author: 'assistant',
    model: 'claude-haiku-5-5',
    effort: 'medium',
    status,
    error: null,
    promptTokens: null,
    parts,
  } satisfies AssistantMessage;
  return {
    id: 'c1',
    title: 'Your week',
    projectId: null,
    temporary: null,
    createdAt: new Date(0).toISOString(),
    updatedAt: new Date(0).toISOString(),
    messages: [answer],
  } as Conversation;
}

function renderChat(conversation: Conversation, onNewConversation = vi.fn(), restored = false) {
  stubFetch({
    [`GET ${APP_PROTOCOL_PATHS.session}`]: () => Response.json(SESSION),
    [`GET ${ARTEMIS_API_PATHS.capabilities}`]: () =>
      Response.json({ assistant: true, dictation: false }),
  });
  const queryClient = createQueryClient();
  queryClient.setQueryDefaults([], { retry: false });
  render(
    <QueryClientProvider client={queryClient}>
      <PlatformProvider>
        <MemoryRouter>
          <EmbedChat
            conversation={conversation}
            canSend
            restored={restored}
            onStarted={() => {}}
            onNewConversation={onNewConversation}
          />
        </MemoryRouter>
      </PlatformProvider>
    </QueryClientProvider>,
  );
  return { onNewConversation };
}

beforeEach(() => {
  // A running answer streams its events: none come here.
  vi.stubGlobal(
    'EventSource',
    class {
      static CLOSED = 2;
      addEventListener() {}
      close() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Artemis in a dock', () => {
  it('shows the latest answer over its composer, closable, with a new conversation', async () => {
    const { onNewConversation } = renderChat(conversationOf([text('Three events this week.')]));

    const answer = await screen.findByRole('region', { name: 'Artemis’s answer' });
    expect(answer.textContent).toContain('Three events this week.');
    expect(screen.getByPlaceholderText('Ask Artemis')).toBeTruthy();
    // Its title opens the conversation in Artemis.
    const open = screen.getByRole('link', { name: /Your week/ });
    expect(open.getAttribute('href')).toContain('c1');
    expect(answer.contains(open)).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'New conversation' }));
    expect(onNewConversation).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('region', { name: 'Artemis’s answer' })).toBeNull();

    // The mascot opens it again, and closes it.
    const mascot = screen.getByRole('button', { name: 'Artemis’s answer' });
    expect(mascot.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(mascot);
    expect(screen.getByRole('region', { name: 'Artemis’s answer' })).toBeTruthy();
    fireEvent.click(mascot);
    expect(screen.queryByRole('region', { name: 'Artemis’s answer' })).toBeNull();
  });

  it('keeps the tab’s answer closed on a reload, unless it is still being written', async () => {
    renderChat(conversationOf([text('Three events this week.')]), vi.fn(), true);
    await screen.findByPlaceholderText('Ask Artemis');
    expect(screen.queryByRole('region', { name: 'Artemis’s answer' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Artemis’s answer' }));
    expect(screen.getByRole('region', { name: 'Artemis’s answer' })).toBeTruthy();
    cleanup();

    renderChat(conversationOf([text('Three')], 'running'), vi.fn(), true);
    expect(await screen.findByRole('region', { name: 'Artemis’s answer' })).toBeTruthy();
  });

  it('closes the answer on Escape before anything else', async () => {
    renderChat(conversationOf([text('Three events this week.')]));
    const input = await screen.findByPlaceholderText('Ask Artemis');

    const passedOn = fireEvent.keyDown(input, { key: 'Escape' });

    expect(passedOn).toBe(false);
    expect(screen.queryByRole('region', { name: 'Artemis’s answer' })).toBeNull();
  });

  it('shows an answer being written only once its text comes, the composer waiting meanwhile', async () => {
    renderChat(conversationOf([], 'running'));
    // The bar waits for the answer: nothing to write meanwhile.
    const input = await screen.findByPlaceholderText('Working…');

    expect(input).toHaveProperty('disabled', true);
    expect(input.closest('form')?.getAttribute('aria-busy')).toBe('true');
    expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Artemis’s answer' })).toBeNull();
    cleanup();

    renderChat(conversationOf([text('Three')], 'running'));
    expect(await screen.findByRole('region', { name: 'Artemis’s answer' })).toBeTruthy();
  });

  it('asks the person to allow a change above the composer, never closable', async () => {
    renderChat(
      conversationOf(
        [
          {
            ...TIMING,
            kind: 'tool',
            id: 'toolu_1',
            tool: 'delete_entity',
            input: {},
            status: 'waiting',
            result: null,
            wait: {
              kind: 'confirmation',
              id: 'wait-1',
              toolUseId: 'toolu_1',
              expiresAt: '2026-12-07T12:10:00.000Z',
              change: {
                operation: 'delete',
                type: 'calendar.event',
                typeNames: { en: 'Event' },
                title: 'Dentist',
                providerName: 'Calendar',
                fields: [],
              },
            },
          },
        ],
        'running',
      ),
    );

    const card = await screen.findByRole('group', { name: 'Delete this?' });
    expect(card.textContent).toContain('Dentist');
    expect(screen.getByRole('button', { name: 'Allow' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    // No text yet: no answer card.
    expect(screen.queryByRole('region', { name: 'Artemis’s answer' })).toBeNull();
  });
});
