import { appPath } from '@ismou-workspace/web-kit';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ARTEMIS_WEB_PATHS } from '../../../src/app.paths';
import { ArtemisPanel } from '../../../src/features/assistant/artemis-panel';

/**
 * The server, as the panel's hooks see it: the main conversation (its messages as the server keeps
 * them), each conversation's turn (its answer while it is written), the calls the panel makes, and
 * the panel's readers, re-rendered when the server moves on.
 */
const fake = vi.hoisted(() => ({
  send: vi.fn(),
  stop: vi.fn(),
  pending: false,
  /** The id the server gives a side conversation started by the panel. */
  newSideId: 'side-1',
  turns: {} as Record<string, { running: boolean; answer?: unknown }>,
  conversations: {} as Record<string, { id: string; messages: Message[] }>,
  readers: new Set<() => void>(),
}));

interface Message {
  id: string;
  role: 'user' | 'assistant';
  metadata: { parentId: string | null; status?: string; error?: null };
  parts: { type: 'text'; text: string }[];
}

vi.mock('@ismou-workspace/artemis-contracts/client', async (importOriginal) => {
  const React = await import('react');
  const actual = await importOriginal<typeof import('@ismou-workspace/artemis-contracts/client')>();
  /** Re-renders the calling reader whenever the server moves on (`setTurn`, `finish`). */
  const useReader = () => {
    const [, rerender] = React.useReducer((count: number) => count + 1, 0);
    React.useEffect(() => {
      fake.readers.add(rerender);
      return () => {
        fake.readers.delete(rerender);
      };
    }, []);
  };
  return {
    ...actual,
    useMainConversation: () => {
      useReader();
      return { data: fake.conversations.main };
    },
    // As the real hook: a question to no conversation starts one, and `onStarted` is told its id
    // once the server accepted it.
    useSendTurn: (conversationId: string | undefined, onStarted: (id: string) => void) => ({
      mutateAsync: (input: unknown) => {
        const id = conversationId ?? fake.newSideId;
        return fake.send(id, input).then(() => {
          if (conversationId === undefined) onStarted(id);
        });
      },
      isPending: fake.pending,
      error: null,
    }),
    // As the real hook: the answer is followed only while it is written. Once its stream has
    // ended, the conversation keeps it (`useConversation`) and the turn shows no answer.
    useTurn: (conversationId?: string) => {
      useReader();
      const turn = (conversationId && fake.turns[conversationId]) || { running: false };
      return { running: turn.running, answer: turn.running ? turn.answer : undefined };
    },
    useConversation: (conversationId?: string) => {
      useReader();
      return { data: conversationId ? fake.conversations[conversationId] : undefined };
    },
    useStopTurn: () => ({ mutate: fake.stop, error: null }),
    useAttachments: () => ({}),
    useEntityAttachments: () => ({}),
  };
});

vi.mock('../../../src/features/chat/use-page-action-waits', () => ({
  usePageActionWaits: () => {},
}));

/** The composer as a plain input: its placeholder, its send on Enter, and what it shows. */
vi.mock('../../../src/features/chat/message-composer', async () => {
  const React = await import('react');
  return {
    MessageComposer: (props: {
      placeholder?: string;
      disabled?: boolean;
      running?: boolean;
      onSend: (message: { text: string; fileIds: string[]; entities: unknown[] }) => unknown;
    }) =>
      React.createElement('input', {
        'aria-label': 'Composer',
        'data-running': String(props.running ?? false),
        placeholder: props.placeholder,
        disabled: props.disabled,
        onKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => {
          if (event.key !== 'Enter') return;
          const input = event.currentTarget;
          const sent = props.onSend({ text: input.value, fileIds: [], entities: [] });
          // As the real composer: cleared once the question is accepted, kept when it is refused.
          const clear = () => {
            input.value = '';
          };
          if (sent instanceof Promise) sent.then(clear, () => undefined);
          else clear();
        },
      }),
  };
});

/** An answer as the server streams it: its text so far, and how it stands. */
function answer(text: string, status: 'running' | 'complete' = 'complete') {
  return {
    parts: text ? [{ type: 'text', text }] : [],
    metadata: { status, error: null },
  };
}

/** The server moves a conversation's turn on, and the panel shows it. */
function setTurn(conversationId: string, turn: { running: boolean; answer?: unknown }) {
  fake.turns[conversationId] = turn;
  act(() => {
    for (const reader of fake.readers) reader();
  });
}

/**
 * The question is answered: the conversation keeps the question and its answer (as the server reads
 * it again), and the turn's stream has ended, so the turn shows no answer any more.
 */
function finish(text: string, conversationId = 'main') {
  const messages = fake.conversations[conversationId]?.messages ?? [];
  const after = messages.at(-1)?.id ?? null;
  const question: Message = {
    id: `question-${messages.length}`,
    role: 'user',
    metadata: { parentId: after },
    parts: [{ type: 'text', text: 'A question' }],
  };
  const reply: Message = {
    id: `answer-${messages.length}`,
    role: 'assistant',
    metadata: { parentId: question.id, status: 'complete', error: null },
    parts: [{ type: 'text', text }],
  };
  fake.conversations[conversationId] = {
    id: conversationId,
    messages: [...messages, question, reply],
  };
  if (conversationId === 'main') fake.conversations.main = fake.conversations[conversationId];
  setTurn(conversationId, { running: false });
}

function renderPanel(props: { embedded?: boolean; onClose?: () => void } = {}) {
  const onClose = props.onClose ?? vi.fn();
  const router = createMemoryRouter(
    [
      {
        path: '*',
        element: <ArtemisPanel open onClose={onClose} canSend embedded={props.embedded} />,
      },
    ],
    { initialEntries: ['/conversations/garden'] },
  );
  render(<RouterProvider router={router} />);
  return { router, onClose };
}

/** The person writes a question and sends it. */
async function ask(text: string) {
  const input = await screen.findByRole('textbox', { name: 'Composer' });
  fireEvent.change(input, { target: { value: text } });
  fireEvent.keyDown(input, { key: 'Enter' });
  // The composer clears once the question is accepted: after the send settles.
  await act(async () => {});
  return input;
}

const followUp = () => screen.queryByRole('button', { name: 'Follow up' });

beforeEach(() => {
  fake.turns = {};
  fake.conversations = { main: { id: 'main', messages: [] } };
  fake.pending = false;
  fake.readers.clear();
  fake.send.mockImplementation(() => Promise.resolve());
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  fake.send.mockReset();
  fake.stop.mockReset();
});

describe('the Artemis panel', () => {
  it('sends the question into the main conversation, and clears the composer', async () => {
    renderPanel();

    const input = await ask('When is the dentist?');

    expect(fake.send).toHaveBeenCalledWith(
      'main',
      expect.objectContaining({ kind: 'message', parentId: null, text: 'When is the dentist?' }),
    );
    expect(input).toHaveProperty('value', '');
  });

  it('asks after the last message of the main conversation', async () => {
    fake.conversations.main = {
      id: 'main',
      messages: [
        {
          id: 'question-0',
          role: 'user',
          metadata: { parentId: null },
          parts: [{ type: 'text', text: 'Hi' }],
        },
        {
          id: 'answer-1',
          role: 'assistant',
          metadata: { parentId: 'question-0', status: 'complete', error: null },
          parts: [{ type: 'text', text: 'Hello' }],
        },
      ],
    };
    renderPanel();

    await ask('And tomorrow?');

    expect(fake.send).toHaveBeenCalledWith(
      'main',
      expect.objectContaining({ parentId: 'answer-1', text: 'And tomorrow?' }),
    );
  });

  it('thinks while no text has come, then shows the answer as it streams, and offers Follow up once complete', async () => {
    renderPanel();
    await ask('Hi');

    setTurn('main', { running: true, answer: answer('', 'running') });
    expect(screen.getByPlaceholderText('Thinking…')).toBeTruthy();
    expect(followUp()).toBeNull();

    setTurn('main', { running: true, answer: answer('Partly', 'running') });
    expect(screen.getByLabelText('Artemis’s answer')).toBeTruthy();
    expect(screen.getByText('Partly')).toBeTruthy();
    expect(followUp()).toBeNull();

    finish('The dentist is on Monday.');
    expect(await screen.findByRole('button', { name: 'Follow up' })).toBeTruthy();
    expect(screen.getByText('The dentist is on Monday.')).toBeTruthy();
    expect(screen.getByPlaceholderText('Ask Artemis anything…')).toBeTruthy();
  });

  it('keeps the answer card and Follow up once its stream has ended, the turn no longer holding it', async () => {
    renderPanel();
    await ask('Hi');
    setTurn('main', { running: true, answer: answer('Done.', 'running') });
    expect(followUp()).toBeNull();

    finish('Done.');

    expect(screen.getByLabelText('Artemis’s answer')).toBeTruthy();
    expect(screen.getByText('Done.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Follow up' })).toBeTruthy();
  });

  it('shows no card before the panel asks, even when the main conversation has an answer', () => {
    fake.conversations.main = {
      id: 'main',
      messages: [
        {
          id: 'question-0',
          role: 'user',
          metadata: { parentId: null },
          parts: [{ type: 'text', text: 'Hi' }],
        },
        {
          id: 'answer-1',
          role: 'assistant',
          metadata: { parentId: 'question-0', status: 'complete', error: null },
          parts: [{ type: 'text', text: 'Written on the main page' }],
        },
      ],
    };
    renderPanel();

    expect(screen.queryByText('Written on the main page')).toBeNull();
    expect(followUp()).toBeNull();
  });

  it('Follow up opens the main chat in this window, and closes the panel', async () => {
    const { router, onClose } = renderPanel();
    await ask('Hi');
    finish('Done.');

    fireEvent.click(await screen.findByRole('button', { name: 'Follow up' }));

    expect(router.state.location.pathname).toBe(ARTEMIS_WEB_PATHS.home);
    expect(onClose).toHaveBeenCalled();
  });

  it('embedded, Follow up opens the main chat in a new tab, and keeps the host page', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const { router, onClose } = renderPanel({ embedded: true });
    await ask('Hi');
    finish('Done.');

    fireEvent.click(await screen.findByRole('button', { name: 'Follow up' }));

    expect(open).toHaveBeenCalledWith(appPath(ARTEMIS_WEB_PATHS.home), '_blank', 'noopener');
    expect(router.state.location.pathname).toBe('/conversations/garden');
    expect(onClose).toHaveBeenCalled();
  });

  it('a new question replaces the card of the last answer, with the answer to it', async () => {
    renderPanel();
    await ask('First?');
    finish('First answer');
    expect(await screen.findByText('First answer')).toBeTruthy();

    await ask('Second?');
    // The card of the last question goes until its answer comes.
    expect(screen.queryByText('First answer')).toBeNull();
    expect(fake.send).toHaveBeenLastCalledWith(
      'main',
      expect.objectContaining({ text: 'Second?', parentId: 'answer-0' }),
    );

    finish('Second answer');
    expect(await screen.findByText('Second answer')).toBeTruthy();
  });

  it('a refused question keeps the card of the last answer, and its Follow up', async () => {
    const { router } = renderPanel();
    await ask('First?');
    finish('First answer');
    expect(await screen.findByText('First answer')).toBeTruthy();

    // The server refuses the next question: its stream never starts.
    fake.send.mockImplementationOnce(() => Promise.reject(new Error('refused')));
    await ask('Second?');
    await act(async () => {});

    expect(screen.getByText('First answer')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Follow up' }));
    expect(router.state.location.pathname).toBe(ARTEMIS_WEB_PATHS.home);
  });

  it('while the question is being accepted, the send is held and nothing is stopped', async () => {
    fake.pending = true;
    renderPanel();

    const input = await screen.findByRole('textbox', { name: 'Composer' });

    expect(input).toHaveProperty('disabled', true);
    expect(input.getAttribute('data-running')).toBe('false');
    expect(fake.stop).not.toHaveBeenCalled();
  });

  it('while the main conversation writes an answer, the question starts a side conversation and the panel follows its answer', async () => {
    const { router } = renderPanel();
    setTurn('main', { running: true, answer: answer('', 'running') });

    const input = await ask('Also the garden?');
    await act(async () => {});

    expect(input.getAttribute('data-running')).toBe('true');
    expect(fake.send).toHaveBeenCalledWith(
      'side-1',
      expect.objectContaining({ kind: 'message', parentId: null, text: 'Also the garden?' }),
    );
    expect(fake.send).not.toHaveBeenCalledWith('main', expect.anything());

    // The side conversation's answer is the one the card shows, while the main one writes on.
    setTurn('side-1', { running: true, answer: answer('In the garden', 'running') });
    expect(screen.getByText('In the garden')).toBeTruthy();
    expect(followUp()).toBeNull();

    // The main conversation ends meanwhile: the side answer goes on in the panel.
    setTurn('main', { running: false });
    setTurn('side-1', { running: true, answer: answer('In the garden, by the wall', 'running') });
    expect(screen.getByText('In the garden, by the wall')).toBeTruthy();

    finish('In the garden, by the wall.', 'side-1');
    expect(await screen.findByRole('button', { name: 'Follow up' })).toBeTruthy();
    expect(screen.getByText('In the garden, by the wall.')).toBeTruthy();

    // Follow up opens the side conversation that answered, closing the panel.
    fireEvent.click(screen.getByRole('button', { name: 'Follow up' }));
    expect(router.state.location.pathname).toBe('/conversations/side-1');
  });

  it('once its side answer has ended, the next question goes back to the main conversation', async () => {
    renderPanel();
    setTurn('main', { running: true, answer: answer('', 'running') });
    await ask('Also the garden?');
    await act(async () => {});
    finish('Yes.', 'side-1');
    setTurn('main', { running: false });
    await screen.findByRole('button', { name: 'Follow up' });

    await ask('And the shed?');

    expect(fake.send).toHaveBeenLastCalledWith(
      'main',
      expect.objectContaining({ kind: 'message', text: 'And the shed?' }),
    );
  });

  it('a side question refused keeps the text in the composer, and shows no card', async () => {
    renderPanel();
    setTurn('main', { running: true, answer: answer('', 'running') });
    fake.send.mockImplementationOnce(() => Promise.reject(new Error('refused')));

    const input = await ask('Also the garden?');
    await act(async () => {});

    expect(input).toHaveProperty('value', 'Also the garden?');
    expect(screen.queryByLabelText('Artemis’s answer')).toBeNull();
    expect(followUp()).toBeNull();
  });

  it('closes on Escape', async () => {
    const { onClose } = renderPanel();
    await screen.findByRole('textbox', { name: 'Composer' });

    fireEvent.keyDown(window, { key: 'Escape' });

    expect(onClose).toHaveBeenCalled();
  });
});
