import { appPath } from '@ismou-workspace/web-kit';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { conversationPath } from '../../../src/app.paths';
import { ArtemisPanel } from '../../../src/features/assistant/artemis-panel';

/**
 * The server, as the panel's hooks see it: each conversation's turn (its answer while it is
 * written), the conversations as the server keeps them, the calls the panel makes, and the
 * panel's readers, re-rendered when the server moves on.
 */
const fake = vi.hoisted(() => ({
  mutate: vi.fn(),
  stop: vi.fn(),
  onStarted: undefined as ((id: string) => void) | undefined,
  pending: false,
  turns: {} as Record<string, { running: boolean; answer?: unknown }>,
  conversations: {} as Record<string, { messages: unknown[] }>,
  readers: new Set<() => void>(),
}));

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
    useSendTurn: (_conversationId: unknown, onStarted: (id: string) => void) => {
      fake.onStarted = onStarted;
      return { mutate: fake.mutate, isPending: fake.pending, error: null };
    },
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
      onSend: (message: { text: string; fileIds: string[]; entities: unknown[] }) => void;
    }) =>
      React.createElement('input', {
        'aria-label': 'Composer',
        'data-running': String(props.running ?? false),
        placeholder: props.placeholder,
        disabled: props.disabled,
        onKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => {
          if (event.key !== 'Enter') return;
          props.onSend({ text: event.currentTarget.value, fileIds: [], entities: [] });
          event.currentTarget.value = '';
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
 * The answer is written: the conversation keeps it (as the server reads it again), and the
 * turn's stream has ended, so the turn shows no answer any more.
 */
function finish(conversationId: string, text: string) {
  fake.conversations[conversationId] = {
    messages: [{ id: `${conversationId}-answer`, role: 'assistant', ...answer(text) }],
  };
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
      { path: '/conversations/:conversationId', element: <p>The conversation</p> },
    ],
    { initialEntries: ['/'] },
  );
  render(<RouterProvider router={router} />);
  return { router, onClose };
}

/** The person writes a question and sends it; the server accepts it as conversation `id`. */
async function ask(text: string, id: string) {
  const input = await screen.findByRole('textbox', { name: 'Composer' });
  fireEvent.change(input, { target: { value: text } });
  fireEvent.keyDown(input, { key: 'Enter' });
  act(() => fake.onStarted?.(id));
  return input;
}

const followUp = () => screen.queryByRole('button', { name: 'Follow up' });

beforeEach(() => {
  fake.turns = {};
  fake.conversations = {};
  fake.pending = false;
  fake.onStarted = undefined;
  fake.readers.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  fake.mutate.mockReset();
  fake.stop.mockReset();
});

describe('the Artemis panel', () => {
  it('sends the question as a new message, and clears the composer', async () => {
    renderPanel();

    const input = await ask('When is the dentist?', 'c1');

    expect(fake.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'message', parentId: null, text: 'When is the dentist?' }),
    );
    expect(input).toHaveProperty('value', '');
  });

  it('thinks while no text has come, then shows the answer as it streams, and offers Follow up once complete', async () => {
    renderPanel();
    await ask('Hi', 'c1');

    setTurn('c1', { running: true, answer: answer('', 'running') });
    expect(screen.getByPlaceholderText('Thinking…')).toBeTruthy();
    expect(followUp()).toBeNull();

    setTurn('c1', { running: true, answer: answer('Partly', 'running') });
    expect(screen.getByLabelText('Artemis’s answer')).toBeTruthy();
    expect(screen.getByText('Partly')).toBeTruthy();
    expect(followUp()).toBeNull();

    finish('c1', 'The dentist is on Monday.');
    expect(await screen.findByRole('button', { name: 'Follow up' })).toBeTruthy();
    expect(screen.getByText('The dentist is on Monday.')).toBeTruthy();
    expect(screen.getByPlaceholderText('Ask Artemis anything…')).toBeTruthy();
  });

  it('keeps the answer card and Follow up once its stream has ended, the turn no longer holding it', async () => {
    renderPanel();
    await ask('Hi', 'c1');
    setTurn('c1', { running: true, answer: answer('Done.', 'running') });
    expect(followUp()).toBeNull();

    finish('c1', 'Done.');

    expect(screen.getByLabelText('Artemis’s answer')).toBeTruthy();
    expect(screen.getByText('Done.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Follow up' })).toBeTruthy();
  });

  it('Follow up opens the conversation in this window, and closes the panel', async () => {
    const { router, onClose } = renderPanel();
    await ask('Hi', 'c1');
    finish('c1', 'Done.');

    fireEvent.click(await screen.findByRole('button', { name: 'Follow up' }));

    expect(router.state.location.pathname).toBe(conversationPath('c1'));
    expect(onClose).toHaveBeenCalled();
  });

  it('embedded, Follow up opens the conversation in a new tab, and keeps the host page', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const { router, onClose } = renderPanel({ embedded: true });
    await ask('Hi', 'c1');
    finish('c1', 'Done.');

    fireEvent.click(await screen.findByRole('button', { name: 'Follow up' }));

    expect(open).toHaveBeenCalledWith(appPath(conversationPath('c1')), '_blank', 'noopener');
    expect(router.state.location.pathname).toBe('/');
    expect(onClose).toHaveBeenCalled();
  });

  it('sending again starts a new conversation, and replaces the card of the last answer', async () => {
    const { router } = renderPanel();
    await ask('First?', 'c1');
    finish('c1', 'First answer');
    expect(await screen.findByText('First answer')).toBeTruthy();

    await ask('Second?', 'c2');
    // The card of the last question goes: the new conversation has no answer yet.
    expect(screen.queryByText('First answer')).toBeNull();
    expect(fake.mutate).toHaveBeenLastCalledWith(
      expect.objectContaining({ text: 'Second?', parentId: null }),
    );

    finish('c2', 'Second answer');
    expect(await screen.findByText('Second answer')).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Follow up' }));
    expect(router.state.location.pathname).toBe(conversationPath('c2'));
  });

  it('a refused question keeps the card of the last answer, and its Follow up', async () => {
    const { router } = renderPanel();
    await ask('First?', 'c1');
    finish('c1', 'First answer');
    expect(await screen.findByText('First answer')).toBeTruthy();

    // The server refuses the next question: no conversation is accepted (`onStarted` never runs).
    const input = await screen.findByRole('textbox', { name: 'Composer' });
    fireEvent.change(input, { target: { value: 'Second?' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(fake.mutate).toHaveBeenLastCalledWith(expect.objectContaining({ text: 'Second?' }));
    expect(screen.getByText('First answer')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Follow up' }));
    expect(router.state.location.pathname).toBe(conversationPath('c1'));
  });

  it('while the first question is being accepted, the send is held and nothing is stopped', async () => {
    fake.pending = true;
    renderPanel();

    const input = await screen.findByRole('textbox', { name: 'Composer' });

    expect(input).toHaveProperty('disabled', true);
    expect(input.getAttribute('data-running')).toBe('false');
    expect(fake.stop).not.toHaveBeenCalled();
  });

  it('closes on Escape', async () => {
    const { onClose } = renderPanel();
    await screen.findByRole('textbox', { name: 'Composer' });

    fireEvent.keyDown(window, { key: 'Escape' });

    expect(onClose).toHaveBeenCalled();
  });
});
