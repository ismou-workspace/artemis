import type { ArtemisUIMessage } from '@ismou-workspace/artemis-contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AssistantMessageView } from '../../../src/features/chat/assistant-message';
import { TurnBusyContext } from '../../../src/features/chat/message-menu';
import { versionsAction } from '../../../src/features/chat/message-versions';
import { PersonMessageView } from '../../../src/features/chat/person-message';

vi.mock('@ismou-workspace/app-react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@ismou-workspace/app-react')>();
  return {
    ...actual,
    useAppSession: () => ({
      account: { id: 'ada', name: 'Ada Lovelace', email: 'ada@example.com', avatar: null },
    }),
  };
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderInClient(ui: React.ReactElement, busy = false) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <TurnBusyContext.Provider value={busy}>{ui}</TurnBusyContext.Provider>
    </QueryClientProvider>,
  );
}

/** An answer as the conversation keeps it: its text, complete. */
function answerOf(text: string, status = 'complete'): ArtemisUIMessage {
  return {
    id: 'answer',
    role: 'assistant',
    parts: text === '' ? [] : [{ type: 'text', text }],
    metadata: { status, error: null, promptTokens: 0 },
  } as unknown as ArtemisUIMessage;
}

/** An answer's search step, done. */
const searchStep = {
  type: 'tool-web_search',
  toolCallId: 'search-1',
  input: { query: 'Analytical Engine' },
  providerExecuted: true,
  state: 'output-available',
  output: { output: null, exitCode: null, sources: [], files: [], error: null },
};

const replyBubbles = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('[data-slot="chat-reply"]'));

const answerView = (
  message: ArtemisUIMessage,
  extra: Partial<React.ComponentProps<typeof AssistantMessageView>> = {},
) => (
  <AssistantMessageView
    conversationId="main"
    message={message}
    onRetry={() => {}}
    onSelectVersion={() => {}}
    {...extra}
  />
);

describe('an answer of Artemis', () => {
  it('splits an answer into bubbles: its prose in one, each code block in its own', () => {
    const { container } = renderInClient(
      answerView(answerOf('Here is the sum.\n\n```ts\nconst sum = 1 + 1;\n```\n\nAnd more.')),
    );

    const bubbles = replyBubbles(container);
    expect(bubbles).toHaveLength(3);
    expect(bubbles[0]?.textContent).toContain('Here is the sum.');
    expect(bubbles[1]?.textContent).toContain('const sum = 1 + 1;');
    expect(bubbles[2]?.textContent).toContain('And more.');
  });

  it('leaves no empty bubble for pictures that are not found', () => {
    const { container } = renderInClient(
      answerView(answerOf('Look.\n\n```images\n{"queries":["Mont Saint-Michel"]}\n```\n\nDone.')),
    );

    // The prose is two bubbles; the picture strip, with nothing to show, is no bubble.
    expect(replyBubbles(container)).toHaveLength(2);
  });

  it('splits a prose answer into one bubble per paragraph, at each double line break', () => {
    const { container } = renderInClient(
      answerView(answerOf('Water it on Monday.\n\nAnd keep the soil moist.')),
    );

    const bubbles = replyBubbles(container);
    expect(bubbles).toHaveLength(2);
    expect(bubbles[0]?.textContent).toContain('Water it on Monday.');
    expect(bubbles[1]?.textContent).toContain('And keep the soil moist.');
  });

  it('shows what the person sent while it was written as a bubble, between its texts', () => {
    const message = {
      id: 'answer',
      role: 'assistant',
      parts: [
        { type: 'text', text: 'Starting on it.' },
        {
          type: 'data-steer',
          data: { text: 'Also the garden', fileIds: [], entities: [], at: '2026-12-17T10:00:00Z' },
        },
        { type: 'text', text: 'Done.' },
      ],
      metadata: { status: 'complete', error: null, promptTokens: 0 },
    } as unknown as ArtemisUIMessage;
    const { container } = renderInClient(answerView(message));

    const bubbles = Array.from(
      container.querySelectorAll('[data-slot="chat-reply"], [data-slot="chat-bubble"]'),
    ).map((bubble) => bubble.textContent);
    expect(bubbles).toEqual(['Starting on it.', 'Also the garden', 'Done.']);
    expect(container.querySelector('[data-slot="chat-bubble"]')?.textContent).toBe(
      'Also the garden',
    );
  });

  it('shows what the person wrote in a bubble of its own', () => {
    const message = {
      id: 'question',
      role: 'user',
      parts: [{ type: 'text', text: 'When do I water the roses?' }],
      metadata: { status: 'complete' },
    } as unknown as ArtemisUIMessage;
    const { container } = renderInClient(
      <PersonMessageView
        conversationId="c1"
        message={message}
        onEdit={() => {}}
        onSelectVersion={() => {}}
      />,
    );

    expect(container.querySelector('[data-slot="chat-bubble"]')?.textContent).toBe(
      'When do I water the roses?',
    );
  });

  it('hangs a reaction on the bubble itself, and keeps "Seen" apart, unless the message is too short to hold both', () => {
    const message = (text: string) =>
      ({
        id: 'question',
        role: 'user',
        parts: [{ type: 'text', text }],
        metadata: { status: 'complete' },
      }) as unknown as ArtemisUIMessage;
    const view = (text: string) => (
      <PersonMessageView
        conversationId="c1"
        message={message(text)}
        seen
        reaction="👍"
        onEdit={() => {}}
        onSelectVersion={() => {}}
      />
    );

    const long = renderInClient(view('When do I water the roses?'));
    const longReaction = long.getByRole('img', { name: 'Reaction from Artemis' });
    const bubble = long.container.querySelector('[data-slot="chat-bubble"]');
    // The reaction's box holds the bubble: it hangs over the bubble's edge, not the column's.
    expect(longReaction.parentElement?.parentElement?.contains(bubble)).toBe(true);
    expect(long.getByText('Seen').parentElement).not.toBe(longReaction.parentElement);
    long.unmount();

    const short = renderInClient(view('Ok'));
    const shortReaction = short.getByRole('img', { name: 'Reaction from Artemis' });
    const seenRow = short.getByText('Seen').parentElement;
    expect(seenRow).not.toBe(shortReaction.parentElement);
    expect(seenRow?.className).toContain('justify-end');
  });

  it('writes a message as a whole: a typing bubble stands while its paragraph is written', () => {
    const { container, rerender } = renderInClient(answerView(answerOf('', 'running')));

    expect(container.querySelector('[data-slot="chat-typing"]')).not.toBeNull();
    expect(replyBubbles(container)).toHaveLength(1);

    // No double line break yet: the words wait in the typing bubble, none shown.
    rerender(
      <QueryClientProvider client={new QueryClient()}>
        {answerView(answerOf('Water it on Monday.', 'running'))}
      </QueryClientProvider>,
    );
    expect(container.querySelector('[data-slot="chat-typing"]')).not.toBeNull();
    expect(container.textContent).not.toContain('Water it on Monday.');

    // A double line break finishes the paragraph: it arrives whole, the typing bubble goes on.
    rerender(
      <QueryClientProvider client={new QueryClient()}>
        {answerView(answerOf('Water it on Monday.\n\nAnd', 'running'))}
      </QueryClientProvider>,
    );
    expect(replyBubbles(container)[0]?.textContent).toContain('Water it on Monday.');
    expect(replyBubbles(container)[0]?.textContent).not.toContain('And');
    expect(container.querySelector('[data-slot="chat-typing"]')).not.toBeNull();
  });

  it('offers copy, regenerate and steps from the right-click menu of an answer bubble', async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const onRetry = vi.fn();
    const { container } = renderInClient(
      answerView(
        {
          ...answerOf('Water it on Monday.'),
          parts: [searchStep, { type: 'text', text: 'Water it on Monday.' }],
        } as unknown as ArtemisUIMessage,
        { onRetry },
      ),
    );

    fireEvent.contextMenu(replyBubbles(container)[0] as HTMLElement);
    const menu = await screen.findByRole('menu', { name: 'Actions for this answer' });
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual(['Copy full answer', 'Regenerate', 'See steps']);

    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Copy full answer' }));
    expect(writeText).toHaveBeenCalledWith('Water it on Monday.');
  });

  it('regenerates from the menu, and disables it while busy', async () => {
    const onRetry = vi.fn();
    const { container, unmount } = renderInClient(answerView(answerOf('Water it.'), { onRetry }));
    fireEvent.contextMenu(replyBubbles(container)[0] as HTMLElement);
    fireEvent.click(
      within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Regenerate' }),
    );
    expect(onRetry).toHaveBeenCalledOnce();
    unmount();

    const busy = renderInClient(answerView(answerOf('Water it.'), { onRetry }), true);
    fireEvent.contextMenu(replyBubbles(busy.container)[0] as HTMLElement);
    const item = within(await screen.findByRole('menu')).getByRole('menuitem', {
      name: 'Regenerate',
    });
    expect(item.hasAttribute('data-disabled')).toBe(true);
  });

  it('opens the steps dialog from the menu, for an answer that has steps', async () => {
    const { container } = renderInClient(
      answerView({
        ...answerOf('Done.'),
        parts: [searchStep, { type: 'text', text: 'Done.' }],
      } as unknown as ArtemisUIMessage),
    );

    fireEvent.contextMenu(replyBubbles(container)[0] as HTMLElement);
    fireEvent.click(
      within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'See steps' }),
    );

    expect(await screen.findByRole('dialog', { name: 'Steps' })).toBeTruthy();
  });

  it('lets the person copy or edit their own message from its bubble', async () => {
    const message = {
      id: 'question',
      role: 'user',
      parts: [{ type: 'text', text: 'When do I water the roses?' }],
      metadata: { status: 'complete' },
    } as unknown as ArtemisUIMessage;
    const onEdit = vi.fn();
    const { container } = renderInClient(
      <PersonMessageView
        conversationId="c1"
        message={message}
        onEdit={onEdit}
        onSelectVersion={() => {}}
      />,
    );

    fireEvent.contextMenu(container.querySelector('[data-slot="chat-bubble"]') as HTMLElement);
    const menu = await screen.findByRole('menu');
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual(['Copy', 'Edit']);
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Edit' }));
    expect(await screen.findByRole('textbox', { name: 'Your message' })).toBeTruthy();
  });
});

describe('the versions of a message', () => {
  const versioned = {
    id: 'second',
    metadata: { versionIds: ['first', 'second', 'third'] },
  } as unknown as Pick<ArtemisUIMessage, 'id' | 'metadata'>;
  const options = {
    title: 'Versions',
    version: (number: number) => `Version ${number}`,
    disabled: false,
    onSelect: () => {},
  };

  it('lists each version, the shown one checked', () => {
    const action = versionsAction(versioned, options);

    expect(action?.choices?.map((choice) => [choice.label, choice.checked])).toEqual([
      ['Version 1', false],
      ['Version 2', true],
      ['Version 3', false],
    ]);
  });

  it('offers nothing for a message with one version', () => {
    expect(versionsAction({ id: 'only', metadata: undefined }, options)).toBeUndefined();
  });
});
