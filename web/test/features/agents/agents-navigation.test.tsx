import { type Agent, MAX_AGENTS } from '@ismou-workspace/artemis-contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AgentsNavigation } from '../../../src/features/agents/agents-navigation';

function agent(id: string, name: string, updatedAt = '2026-12-01T10:00:00.000Z'): Agent {
  return {
    id,
    name,
    color: 'green',
    form: 'flower',
    instructions: '',
    conversationId: `${id}-conversation`,
    running: false,
    unread: false,
    updatedAt,
  } as Agent;
}

/** The server: the agents it holds, and what it answers to each request. */
function stubServer(agents: Agent[]) {
  const requests: { method: string; path: string }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost');
      const method = init?.method ?? 'GET';
      requests.push({ method, path: url.pathname });
      return Response.json(agents);
    }),
  );
  return requests;
}

function renderNavigation(
  path = '/',
  props: Partial<ComponentProps<typeof AgentsNavigation>> = {},
) {
  const navigation = (
    <AgentsNavigation artemisThinking={false} onOpenArtemis={() => {}} {...props} />
  );
  const router = createMemoryRouter(
    [
      { path: '/agents/:agentId', element: navigation },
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

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the agents in the sidebar', () => {
  it('lists Artemis first, opening its panel, with no menu to edit or remove it', async () => {
    stubServer([agent('gardener', 'Gardener')]);
    const onOpenArtemis = vi.fn();
    renderNavigation('/', { onOpenArtemis });

    const artemis = await screen.findByRole('button', { name: 'Artemis' });
    expect(screen.queryByRole('button', { name: 'Actions for Artemis' })).toBeNull();
    fireEvent.click(artemis);
    expect(onOpenArtemis).toHaveBeenCalledTimes(1);
  });

  it('lists the agents, each one a link to its chat', async () => {
    stubServer([agent('gardener', 'Gardener'), agent('cook', 'Cook')]);
    const router = renderNavigation();

    const gardener = await screen.findByRole('link', { name: /Gardener/ });
    expect(screen.getByRole('link', { name: /Cook/ })).toBeTruthy();

    fireEvent.click(gardener);
    expect(router.state.location.pathname).toBe('/agents/gardener');
  });

  it('shows a note while the account has no agent', async () => {
    stubServer([]);
    renderNavigation();

    expect(await screen.findByText('Your agents will show here.')).toBeTruthy();
  });

  it('opens the dialog to create an agent from the + button', async () => {
    stubServer([]);
    renderNavigation();
    await screen.findByText('Your agents will show here.');

    fireEvent.click(screen.getByRole('button', { name: 'New agent' }));

    expect(await screen.findByText('Name')).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('disables the + button at the maximum of agents, with the reason as its hint', async () => {
    const full = Array.from({ length: MAX_AGENTS }, (_, index) =>
      agent(`agent-${index}`, `Agent ${index}`),
    );
    stubServer(full);
    renderNavigation();
    await screen.findByRole('link', { name: new RegExp(`Agent ${MAX_AGENTS - 1}$`) });

    const add = screen.getByRole('button', { name: 'New agent' });
    expect(add).toHaveProperty('disabled', true);
    expect(add.getAttribute('title')).toBe(
      `An account holds ${MAX_AGENTS} agents at most: delete one first.`,
    );
  });

  it('asks for confirmation before deleting an agent from its menu', async () => {
    stubServer([agent('gardener', 'Gardener')]);
    renderNavigation('/agents/gardener');
    const row = await screen.findByRole('link', { name: /Gardener/ });

    fireEvent.click(
      within(row.parentElement as HTMLElement).getByRole('button', {
        name: 'Actions for Gardener',
      }),
    );
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }));

    expect(await screen.findByText('Delete “Gardener”?')).toBeTruthy();
  });
});
