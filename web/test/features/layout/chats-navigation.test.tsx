import type { ConversationSummary } from '@ismou-workspace/artemis-contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChatsNavigation } from '../../../src/features/layout/chats-navigation';

function chat(id: string, title: string | null, isMain = false): ConversationSummary {
  return {
    id,
    title,
    isMain,
    updatedAt: '2026-12-01T10:00:00.000Z',
    running: false,
    unread: false,
  };
}

/** The server: the conversations the account holds, the main one among them. */
function stubServer(conversations: ConversationSummary[]) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(conversations)),
  );
}

function renderNavigation(path = '/') {
  const navigation = <ChatsNavigation artemisThinking={false} />;
  const router = createMemoryRouter(
    [
      { path: '/conversations/:conversationId', element: navigation },
      { path: '*', element: navigation },
    ],
    { initialEntries: [path] },
  );
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

/** Opens the side chats section, folded by default. */
async function openSideChats() {
  fireEvent.click(await screen.findByRole('button', { name: 'Side chats' }));
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the chats in the sidebar', () => {
  it('lists Artemis first, a link to the main chat, then the side chats', async () => {
    stubServer([chat('main', null, true), chat('garden', 'Garden plans')]);
    const router = renderNavigation('/conversations/garden');

    const artemis = await screen.findByRole('link', { name: 'Artemis' });
    expect(artemis.getAttribute('href')).toBe('/');
    fireEvent.click(artemis);
    expect(router.state.location.pathname).toBe('/');
  });

  it('folds the side chats by default: none of them shows until the section opens', async () => {
    stubServer([chat('main', null, true), chat('garden', 'Garden plans')]);
    renderNavigation();

    const toggle = await screen.findByRole('button', { name: 'Side chats' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('link', { name: /Garden plans/ })).toBeNull();

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(await screen.findByRole('link', { name: /Garden plans/ })).toBeTruthy();
  });

  it('lists the side chats, the main chat not among them', async () => {
    stubServer([chat('main', null, true), chat('garden', 'Garden plans'), chat('cook', null)]);
    const router = renderNavigation();
    await openSideChats();

    const garden = await screen.findByRole('link', { name: /Garden plans/ });
    expect(screen.getByRole('link', { name: /New conversation/ })).toBeTruthy();
    expect(
      screen.getAllByRole('link', { name: /Artemis|New conversation|Garden plans/ }),
    ).toHaveLength(3);

    fireEvent.click(garden);
    expect(router.state.location.pathname).toBe('/conversations/garden');
  });

  it('shows a note while there is no side chat', async () => {
    stubServer([chat('main', null, true)]);
    renderNavigation();
    await openSideChats();

    expect(await screen.findByText('The chats you start on the side show here.')).toBeTruthy();
  });

  it('starts a new side chat under a new id from the + button, folded or not', async () => {
    stubServer([chat('main', null, true)]);
    const router = renderNavigation();
    await screen.findByRole('button', { name: 'Side chats' });

    fireEvent.click(screen.getByRole('button', { name: 'New chat' }));

    expect(router.state.location.pathname).toMatch(
      /^\/conversations\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
  });

  it('names the spinner of a side chat whose answer is written', async () => {
    stubServer([chat('main', null, true), { ...chat('garden', 'Garden plans'), running: true }]);
    renderNavigation();
    await openSideChats();

    expect(await screen.findByText('Artemis is answering')).toBeTruthy();
  });

  it('asks for confirmation before deleting a side chat from its menu', async () => {
    stubServer([chat('main', null, true), chat('garden', 'Garden plans')]);
    renderNavigation('/conversations/garden');
    await openSideChats();
    const row = await screen.findByRole('link', { name: /Garden plans/ });

    fireEvent.click(
      within(row.parentElement as HTMLElement).getByRole('button', {
        name: 'Actions for Garden plans',
      }),
    );
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }));

    expect(await screen.findByText('Delete “Garden plans”?')).toBeTruthy();
  });
});
