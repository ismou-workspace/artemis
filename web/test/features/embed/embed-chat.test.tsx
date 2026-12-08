import { PlatformProvider } from '@ismou-workspace/app-react';
import {
  type AnswerStatus,
  ARTEMIS_API_PATHS,
  type ArtemisUIMessage,
  type ArtemisUIMessageChunk,
  type ArtemisUIMessagePart,
  type Conversation,
  type MessageMetadata,
} from '@ismou-workspace/artemis-contracts';
import { APP_PROTOCOL_PATHS, type AppSessionState, fillPath } from '@ismou-workspace/contracts';
import { createQueryClient } from '@ismou-workspace/web-kit';
import { stubFetch } from '@ismou-workspace/web-kit/testing';
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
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

const text = (value: string): ArtemisUIMessagePart => ({ type: 'text', text: value });

const metadataOf = (status: AnswerStatus): MessageMetadata => ({
  parentId: 'person',
  versionIds: ['answer'],
  createdAt: new Date(0).toISOString(),
  model: 'claude-haiku-5-5',
  effort: 'medium',
  status,
  error: null,
  promptTokens: null,
});

/** A conversation ending with an answer of these parts, in this state. */
function conversationOf(
  parts: ArtemisUIMessagePart[],
  status: AnswerStatus = 'complete',
): Conversation {
  const answer: ArtemisUIMessage = {
    id: 'answer',
    role: 'assistant',
    metadata: metadataOf(status),
    parts,
  };
  return {
    id: 'c1',
    title: 'Your week',
    projectId: null,
    temporary: null,
    updatedAt: new Date(0).toISOString(),
    running: status === 'running',
    unread: false,
    messages: [answer],
  };
}

/** The answer being written, as the server streams it: these chunks, then nothing yet. */
function streaming(chunks: ArtemisUIMessageChunk[]) {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify(chunk)}

`),
        );
      }
    },
  });
  return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } });
}

const START: ArtemisUIMessageChunk = {
  type: 'start',
  messageId: 'answer',
  messageMetadata: metadataOf('running'),
};

function renderChat(
  conversation: Conversation,
  { onNewConversation = vi.fn(), restored = false, turn = [] as ArtemisUIMessageChunk[] } = {},
) {
  stubFetch({
    [`GET ${APP_PROTOCOL_PATHS.session}`]: () => Response.json(SESSION),
    [`GET ${ARTEMIS_API_PATHS.capabilities}`]: () =>
      Response.json({ assistant: true, dictation: false }),
    // A running answer streams from its start.
    [`GET ${fillPath(ARTEMIS_API_PATHS.turn, { conversationId: conversation.id })}`]: () =>
      streaming(turn),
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
    renderChat(conversationOf([text('Three events this week.')]), { restored: true });
    await screen.findByPlaceholderText('Ask Artemis');
    expect(screen.queryByRole('region', { name: 'Artemis’s answer' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Artemis’s answer' }));
    expect(screen.getByRole('region', { name: 'Artemis’s answer' })).toBeTruthy();
    cleanup();

    renderChat(conversationOf([text('Three')], 'running'), { restored: true });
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

  it('shows the answer as it streams', async () => {
    renderChat(conversationOf([], 'running'), {
      turn: [
        START,
        { type: 'text-start', id: 'answer-0' },
        { type: 'text-delta', id: 'answer-0', delta: 'Three events ' },
        { type: 'text-delta', id: 'answer-0', delta: 'this week.' },
      ],
    });

    const answer = await screen.findByRole('region', { name: 'Artemis’s answer' });
    expect(answer.textContent).toContain('Three events this week.');
    expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy();
  });

  it('asks the person to allow a change above the composer, never closable', async () => {
    renderChat(conversationOf([], 'running'), {
      turn: [
        START,
        {
          type: 'tool-input-start',
          toolCallId: 'toolu_1',
          toolName: 'delete_entity',
        },
        {
          type: 'data-wait',
          id: 'wait-1',
          data: {
            open: true,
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
        },
      ],
    });

    const card = await screen.findByRole('group', { name: 'Delete this?' });
    expect(card.textContent).toContain('Dentist');
    expect(screen.getByRole('button', { name: 'Allow' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    // No text yet: no answer card.
    expect(screen.queryByRole('region', { name: 'Artemis’s answer' })).toBeNull();
  });
});
