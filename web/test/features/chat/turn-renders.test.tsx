import type { ArtemisUIMessage } from '@ismou-workspace/artemis-contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConversationChat } from '../../../src/features/chat/conversation-chat';

/*
 * A whole turn through the conversation, the hooks that stream it standing in: what each step
 * draws again. A new bubble draws only itself; the bubbles already written are not drawn again,
 * and the end of the turn, or the server's copy replacing the streamed one, draws no bubble again
 * but the menus whose state changed.
 */

const turn = vi.hoisted(() => ({ running: false, answer: undefined as unknown }));
const stable = vi.hoisted(() => {
  const noop = () => {};
  return { noop };
});
const draws = vi.hoisted(() => new Map<string, number>());

vi.mock('@ismou-workspace/artemis-contracts/client', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useTurn: () => ({ running: turn.running, answer: turn.answer }),
  useSendTurn: () => ({ mutate: stable.noop, isPending: false, error: null }),
  useStopTurn: () => ({ mutate: stable.noop, error: null }),
  useSelectBranch: () => ({ mutate: stable.noop, error: null }),
  useAttachments: () => ({
    add: stable.noop,
    clear: stable.noop,
    ready: true,
    attachments: [],
    list: [],
  }),
  useEntityAttachments: () => ({ clear: stable.noop, entities: [], list: [] }),
  useConversationCompaction: () => ({ data: undefined }),
  useCapabilities: () => ({ data: { assistant: true } }),
}));

vi.mock('@ismou-workspace/app-react', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useAppSession: () => ({
    account: { id: 'a', name: 'A', email: 'a@x', avatar: null },
    administrator: false,
  }),
  usePreferences: () => ({ data: undefined }),
}));

vi.mock('@ismou-workspace/ui', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  // Counts how often a bubble is drawn: its own function runs once per draw.
  const counted = (name: string, Component: (props: unknown) => unknown) =>
    function Counted(props: unknown) {
      draws.set(name, (draws.get(name) ?? 0) + 1);
      return Component(props);
    };
  return {
    ...actual,
    ChatReply: counted('ChatReply', actual.ChatReply as (props: unknown) => unknown),
  };
});

afterEach(cleanup);
beforeEach(() => {
  draws.clear();
  turn.running = false;
  turn.answer = undefined;
});

const person = {
  id: 'p1',
  role: 'user',
  parts: [{ type: 'text', text: 'Hi there' }],
  metadata: { parentId: null, versionIds: ['p1'], createdAt: '2026-12-17T10:00:00Z' },
} as unknown as ArtemisUIMessage;

const answer = (parts: unknown[], status: string) =>
  ({
    id: 'a1',
    role: 'assistant',
    parts,
    metadata: {
      parentId: 'p1',
      versionIds: ['a1'],
      createdAt: '2026-12-17T10:00:01Z',
      status,
      error: null,
      promptTokens: 0,
    },
  }) as unknown as ArtemisUIMessage;

const text = (value: string) => ({ type: 'text', text: value, state: 'streaming' });
const search = {
  type: 'tool-web_search',
  toolCallId: 's1',
  input: { query: 'x' },
  providerExecuted: true,
  state: 'output-available',
  output: { output: null, exitCode: null, sources: [], files: [], error: null },
};

describe('a turn of the conversation', () => {
  it('draws only the bubble that changes, as the answer is written and ends', async () => {
    const client = new QueryClient();
    const conversation = (messages: ArtemisUIMessage[]) =>
      ({
        id: 'c',
        title: 'T',
        messages,
        activeLeafId: null,
        unread: false,
        running: false,
      }) as never;
    const ui = (messages: ArtemisUIMessage[]) => (
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <ConversationChat
            conversationId="c"
            conversation={conversation(messages)}
            placeholder=""
            canSend
            header={() => <span>header</span>}
          />
        </MemoryRouter>
      </QueryClientProvider>
    );
    const { rerender } = render(ui([person]));
    const step = (
      run: boolean,
      streamed: ArtemisUIMessage | undefined,
      messages: ArtemisUIMessage[],
    ) => {
      turn.running = run;
      turn.answer = streamed;
      draws.clear();
      rerender(ui(messages));
      return draws.get('ChatReply') ?? 0;
    };

    // A new paragraph draws the bubble it closes and the typing bubble after it, no more.
    expect(step(true, answer([], 'running'), [person])).toBeLessThanOrEqual(1);
    expect(step(true, answer([text('First.')], 'running'), [person])).toBeLessThanOrEqual(1);
    expect(step(true, answer([text('First.\n\nSecond')], 'running'), [person])).toBeLessThanOrEqual(
      2,
    );
    // A step adds one: the menus of the bubbles already written take it (once).
    expect(
      step(true, answer([text('First.\n\nSecond'), search], 'running'), [person]),
    ).toBeLessThanOrEqual(3);
    // Text after the step: the bubbles already written stay as they are.
    const written = [text('First.\n\nSecond'), search, text('Third\n\nFourth')];
    expect(step(true, answer(written, 'running'), [person])).toBeLessThanOrEqual(2);
    // The end: the menus change once; the server's copy then replaces the streamed one, and no bubble
    // is drawn again for it.
    expect(step(false, answer(written, 'complete'), [person])).toBeLessThanOrEqual(4);
    expect(step(false, undefined, [person, answer(written, 'complete')])).toBe(0);
  });
});
