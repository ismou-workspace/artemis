import { ARTEMIS_API_PATHS, type ServiceSetting } from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { createQueryClient } from '@ismou-workspace/web-kit';
import { stubFetch } from '@ismou-workspace/web-kit/testing';
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProvidersSection } from '../../../src/features/settings/providers-section';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the providers of Artemis', () => {
  it('start empty; one is chosen, given its key, then listed with its features', async () => {
    const settings: ServiceSetting[] = [
      { service: 'melious', keys: [], limit: 1, url: null, region: null },
      { service: 'openai', keys: [], limit: 1, url: null, region: null },
    ];
    const saved: unknown[] = [];
    stubFetch({
      [`GET ${ARTEMIS_API_PATHS.services}`]: () => Response.json(settings),
      [`PUT ${fillPath(ARTEMIS_API_PATHS.service, { service: 'openai' })}`]: async ({ init }) => {
        saved.push(JSON.parse(String(init?.body)));
        settings[1] = {
          service: 'openai',
          limit: 1,
          keys: [{ id: 'k', keyHint: '7890', updatedAt: new Date(0).toISOString() }],
          url: null,
          region: null,
        };
        return Response.json(settings[1]);
      },
    });
    render(
      <QueryClientProvider client={createQueryClient()}>
        <ProvidersSection />
      </QueryClientProvider>,
    );

    expect(await screen.findByText('No provider yet')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add a provider' }));
    fireEvent.click(screen.getByRole('button', { name: /OpenAI/ }));
    // Back to the choice, then chosen again.
    fireEvent.click(screen.getByRole('button', { name: 'Back to the providers' }));
    fireEvent.click(screen.getByRole('button', { name: /OpenAI/ }));
    fireEvent.change(screen.getByLabelText('API key'), { target: { value: 'sk-test-key-7890' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(
      await screen.findByText('Answers · Dictation · Image generation · Web search · ••••7890'),
    ).toBeTruthy();
    expect(saved).toEqual([{ key: 'sk-test-key-7890' }]);
    expect(screen.getByRole('button', { name: 'Manage OpenAI' })).toBeTruthy();
  });
});
