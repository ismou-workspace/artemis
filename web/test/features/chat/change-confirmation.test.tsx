import { ARTEMIS_API_PATHS, type Wait } from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { createQueryClient } from '@ismou-workspace/web-kit';
import { stubFetch } from '@ismou-workspace/web-kit/testing';
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChangeConfirmation } from '../../../src/features/chat/change-confirmation';

type Confirmation = Extract<Wait, { kind: 'confirmation' }>;

const WAIT: Confirmation = {
  kind: 'confirmation',
  id: 'wait-1',
  toolUseId: 'toolu_1',
  expiresAt: '2026-12-07T12:10:00.000Z',
  change: {
    operation: 'update',
    type: 'calendar.event',
    typeNames: { en: 'Event', fr: 'Événement' },
    title: 'Dentist',
    providerName: 'Calendar',
    fields: [
      { name: 'title', before: 'Dentist', after: 'Dentist (moved)' },
      { name: 'notes', after: 'Bring the card' },
    ],
  },
};

const ANSWER_PATH = fillPath(ARTEMIS_API_PATHS.turnWait, {
  conversationId: 'c1',
  waitId: 'wait-1',
});

function renderConfirmation(status = 204, floating = false) {
  const fetchMock = stubFetch({
    [`POST ${ANSWER_PATH}`]: () =>
      status === 204
        ? new Response(null, { status })
        : Response.json(
            { error: { message: 'It was already answered, or it ended.' } },
            { status },
          ),
  });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <ChangeConfirmation conversationId="c1" wait={WAIT} floating={floating} />
    </QueryClientProvider>,
  );
  return fetchMock;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('a change to confirm', () => {
  it('shows what changes, field by field, before and after', () => {
    renderConfirmation();

    expect(screen.getByRole('group', { name: 'Change this?' })).toBeTruthy();
    expect(screen.getByText('Event · Dentist · Calendar')).toBeTruthy();
    expect(screen.getByText('Dentist → Dentist (moved)')).toBeTruthy();
    expect(screen.getByText('Empty → Bring the card')).toBeTruthy();
  });

  it('sends the person’s answer, once', async () => {
    const fetchMock = renderConfirmation();

    fireEvent.click(
      screen.getByRole('button', { name: 'Allow every change for the rest of this answer' }),
    );

    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    const [, init] = fetchMock.mock.calls[0] ?? [];
    expect(JSON.parse(String(init?.body))).toEqual({ kind: 'confirmation', decision: 'allow-all' });
    await waitFor(() =>
      expect((screen.getByRole('button', { name: 'Allow' }) as HTMLButtonElement).disabled).toBe(
        true,
      ),
    );
  });

  it('says so when another page answered first', async () => {
    renderConfirmation(409);

    fireEvent.click(screen.getByRole('button', { name: 'Deny' }));

    expect(await screen.findByText('Your answer could not be sent')).toBeTruthy();
  });

  it('floats over another app, never closable, in the dock', async () => {
    const fetchMock = renderConfirmation(204, true);

    const card = screen.getByRole('group', { name: 'Change this?' });
    expect(card.dataset.slot).toBe('floating-card');
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Allow' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  });
});
