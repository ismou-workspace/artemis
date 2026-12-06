import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProjectDialog } from '../../../src/features/projects/project-dialog';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderDialog() {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const onSaved = vi.fn();
  render(
    <QueryClientProvider client={queryClient}>
      <ProjectDialog open onOpenChange={() => {}} onSaved={onSaved} />
    </QueryClientProvider>,
  );
  return { onSaved };
}

describe('the project dialog', () => {
  it('asks for a name before creating', () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    renderDialog();

    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    expect(screen.getByText('Give it a name of 60 characters at most.')).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('creates the project with its colour and instructions', async () => {
    const project = {
      id: 'project',
      name: 'Garden',
      color: 'green',
      instructions: 'We live in Lyon.',
      createdAt: '2026-12-06T10:00:00.000Z',
      updatedAt: '2026-12-06T10:00:00.000Z',
    };
    const fetch = vi.fn(async () => Response.json(project, { status: 201 }));
    vi.stubGlobal('fetch', fetch);
    const { onSaved } = renderDialog();

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: ' Garden ' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Green' }));
    fireEvent.change(screen.getByLabelText('Instructions'), {
      target: { value: 'We live in Lyon.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    await vi.waitFor(() => expect(onSaved).toHaveBeenCalledWith(project));
    const [, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({
      name: 'Garden',
      color: 'green',
      instructions: 'We live in Lyon.',
    });
  });
});
