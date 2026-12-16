import type { ConversationSummary, SearchResults } from '@ismou-workspace/artemis-contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ArtemisSearch } from '../../../src/features/search/artemis-search';

vi.mock('@ismou-workspace/app-react', () => ({
  useAppSession: () => ({
    account: {
      id: 'ada',
      name: 'Ada Lovelace',
      email: 'ada@example.com',
      avatar: { kind: 'generated', seed: 'ada' },
    },
  }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const GARDEN: ConversationSummary = {
  id: 'garden',
  title: 'Garden plans',
  isMain: false,
  updatedAt: '2026-11-02T10:00:00.000Z',
  running: false,
  unread: false,
};

const MAIN: ConversationSummary = {
  id: 'main',
  title: 'Morning questions',
  isMain: true,
  updatedAt: '2026-11-04T10:00:00.000Z',
  running: false,
  unread: false,
};

const RECENT: SearchResults = {
  groups: [{ kind: 'conversations', total: 2, items: [MAIN, GARDEN] }],
};

const FOUND: SearchResults = {
  groups: [
    { kind: 'conversations', total: 1, items: [GARDEN] },
    {
      kind: 'messages',
      total: 3,
      items: [
        {
          id: 'answer',
          conversation: { id: 'roses', title: 'Roses' },
          author: 'assistant',
          createdAt: '2026-11-03T10:00:00.000Z',
          excerpt: '…plant the garden roses in March…',
        },
        {
          id: 'question',
          conversation: { id: 'roses', title: 'Roses' },
          author: 'person',
          createdAt: '2026-11-03T09:00:00.000Z',
          excerpt: 'When should I plant my garden?',
        },
      ],
    },
  ],
};

/** The server: what each search finds. */
function stubServer() {
  const searches: URLSearchParams[] = [];
  const fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://localhost');
    searches.push(url.searchParams);
    return Response.json(url.searchParams.get('q') ? FOUND : RECENT);
  });
  vi.stubGlobal('fetch', fetch);
  return searches;
}

function renderSearch(path = '/') {
  const router = createMemoryRouter([{ path: '*', Component: ArtemisSearch }], {
    initialEntries: [path],
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: /Search in Artemis/ }));
  return { router, input: screen.getByRole('combobox', { name: 'Search in Artemis' }) };
}

const pathOf = (router: ReturnType<typeof createMemoryRouter>) =>
  `${router.state.location.pathname}${router.state.location.search}`;

describe('the search', () => {
  it('opens on the recent conversations only', async () => {
    const searches = stubServer();
    renderSearch();

    const recent = await screen.findByRole('group', { name: 'Recent conversations' });
    expect(
      within(recent)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual([
      expect.stringContaining('Morning questions'),
      expect.stringContaining('Garden plans'),
    ]);
    expect(searches.map((params) => params.get('q'))).toEqual(['']);
    // No query, no chips.
    expect(screen.queryByRole('group', { name: 'Show results of' })).toBeNull();
  });

  it('opens a side conversation on its page', async () => {
    stubServer();
    const { router } = renderSearch();
    const recent = await screen.findByRole('group', { name: 'Recent conversations' });

    fireEvent.click(within(recent).getAllByRole('option')[1] as HTMLElement);
    expect(pathOf(router)).toBe('/conversations/garden');
  });

  it('searches once typing settles, and shows conversations and messages', async () => {
    const searches = stubServer();
    const { input } = renderSearch();
    await screen.findByRole('group', { name: 'Recent conversations' });

    for (const typed of ['g', 'ga', 'gar', 'garden']) {
      fireEvent.change(input, { target: { value: typed } });
    }
    const messages = await screen.findByRole('group', { name: 'Messages' });
    expect(searches.map((params) => params.get('q'))).toEqual(['', 'garden']);

    const conversations = screen.getByRole('group', { name: 'Conversations' });
    expect(within(conversations).getByRole('option').textContent).toContain('Garden plans');
    const found = within(messages).getAllByRole('option');
    expect(found.map((option) => option.textContent)).toEqual([
      expect.stringContaining('Roses…plant the garden roses in March…'),
      expect.stringContaining('RosesWhen should I plant my garden?'),
    ]);
    // Who wrote each: Artemis, then the person.
    expect(within(found[0] as HTMLElement).getByRole('img', { name: 'Artemis' })).toBeTruthy();
    expect(within(found[1] as HTMLElement).getByRole('img', { name: 'Ada Lovelace' })).toBeTruthy();
    // The words searched are marked.
    expect(found[0]?.querySelector('mark')?.textContent).toBe('garden');

    const chips = within(screen.getByRole('group', { name: 'Show results of' })).getAllByRole(
      'button',
    );
    expect(chips.map((chip) => chip.textContent)).toEqual(['All', 'Conversations1', 'Messages3']);
  });

  it('narrows the results to one kind', async () => {
    const searches = stubServer();
    const { input } = renderSearch();
    fireEvent.change(input, { target: { value: 'garden' } });
    await screen.findByRole('group', { name: 'Messages' });

    fireEvent.click(screen.getByRole('button', { name: /^Messages/ }));
    await waitFor(() => expect(searches.at(-1)?.get('kind')).toBe('messages'));
    expect(searches.at(-1)?.get('q')).toBe('garden');
  });

  it('opens a message in its conversation, at that message', async () => {
    stubServer();
    const { router, input } = renderSearch();
    fireEvent.change(input, { target: { value: 'garden' } });
    const messages = await screen.findByRole('group', { name: 'Messages' });

    fireEvent.click(within(messages).getAllByRole('option')[1] as HTMLElement);
    expect(pathOf(router)).toBe('/conversations/roses?message=question');
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('renames and deletes a conversation from the actions of its highlighted result', async () => {
    stubServer();
    renderSearch();
    const recent = await screen.findByRole('group', { name: 'Recent conversations' });
    // Hovering a result highlights it: its actions button (in the search bar) is for it.
    const row = within(recent).getByText('Garden plans').closest('[role="option"]');
    if (!(row instanceof HTMLElement)) throw new Error('The result has no option row.');
    fireEvent.pointerMove(row);

    fireEvent.click(screen.getByRole('button', { name: 'Actions for Garden plans' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Rename' }));
    expect(await screen.findByText('Rename the conversation')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    fireEvent.click(screen.getByRole('button', { name: 'Actions for Garden plans' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    expect(await screen.findByText('Delete “Garden plans”?')).toBeTruthy();
  });
});
