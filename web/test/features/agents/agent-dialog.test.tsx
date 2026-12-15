import type { Agent } from '@ismou-workspace/artemis-contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AgentDialog } from '../../../src/features/agents/agent-dialog';

const GARDENER: Agent = {
  id: 'gardener',
  name: 'Gardener',
  color: 'green',
  form: 'flower',
  instructions: 'Water at dawn.',
  conversationId: 'gardener-conversation',
  running: false,
  unread: false,
  updatedAt: '2026-12-01T10:00:00.000Z',
} as Agent;

/** The server: each request, and the agent it answers with. */
function stubServer() {
  const requests: { method: string; path: string; body?: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'http://localhost');
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      requests.push({ method: init?.method ?? 'GET', path: url.pathname, body });
      const saved = { ...GARDENER, ...body, id: GARDENER.id };
      return Response.json(saved);
    }),
  );
  return requests;
}

function renderDialog(props: Partial<Parameters<typeof AgentDialog>[0]> = {}) {
  const onOpenChange = vi.fn();
  const onSaved = vi.fn();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <AgentDialog open onOpenChange={onOpenChange} onSaved={onSaved} {...props} />
    </QueryClientProvider>,
  );
  return { onOpenChange, onSaved };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the agent dialog', () => {
  it('creates an agent with the name, colour, form and instructions chosen, then closes', async () => {
    const requests = stubServer();
    const { onOpenChange, onSaved } = renderDialog();
    expect(screen.getByRole('heading', { name: 'New agent' })).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Cook' } });
    fireEvent.click(screen.getByLabelText('Violet'));
    fireEvent.click(screen.getByLabelText('Flower'));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.change(screen.getByLabelText('Instructions'), {
      target: { value: 'Cook for two.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(requests).toEqual([
      {
        method: 'POST',
        path: '/api/agents',
        body: { name: 'Cook', color: 'violet', form: 'flower', instructions: 'Cook for two.' },
      },
    ]);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('edits an agent: its fields start as they are, and the changed name is saved with them', async () => {
    const requests = stubServer();
    renderDialog({ agent: GARDENER });

    expect(screen.getByText('Edit the agent')).toBeTruthy();
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Gardener');
    expect(screen.getByLabelText('Green').getAttribute('data-state')).toBe('on');

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Head gardener' } });
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect((screen.getByLabelText('Instructions') as HTMLTextAreaElement).value).toBe(
      'Water at dawn.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0]).toEqual({
      method: 'PATCH',
      path: '/api/agents/gardener',
      body: {
        name: 'Head gardener',
        color: 'green',
        form: 'flower',
        instructions: 'Water at dawn.',
      },
    });
  });

  it('refuses a name that is empty, without asking the server', async () => {
    const requests = stubServer();
    renderDialog();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect(await screen.findByText('Give it a name of 1 to 60 characters.')).toBeTruthy();
    expect(screen.queryByLabelText('Instructions')).toBeNull();
    expect(requests).toHaveLength(0);
  });

  it('goes back to the appearance step with what was chosen kept', () => {
    stubServer();
    renderDialog();

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Cook' } });
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));

    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Cook');
  });
});
