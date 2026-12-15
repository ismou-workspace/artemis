import type { Agent } from '@ismou-workspace/artemis-contracts';
import { renderHook } from '@testing-library/react';
import type React from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  useDocumentPrimary,
  useRoutePrimary,
} from '../../../src/features/layout/use-document-primary';

const agents = vi.hoisted(() => ({
  data: [] as Agent[],
}));

vi.mock('@ismou-workspace/artemis-contracts/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@ismou-workspace/artemis-contracts/client')>();
  return { ...actual, useAgents: () => ({ data: agents.data }) };
});

const GARDENER = {
  id: 'gardener',
  name: 'Gardener',
  color: 'green',
  form: 'flower',
  conversationId: 'gardener-conversation',
  running: false,
  unread: false,
  updatedAt: '2026-12-01T10:00:00.000Z',
} as Agent;

const primary = () => document.documentElement.dataset.primary;

function inRoute(path: string) {
  return ({ children }: { children: React.ReactNode }) => (
    <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter>
  );
}

afterEach(() => {
  agents.data = [];
  delete document.documentElement.dataset.primary;
});

describe('the document’s primary colour', () => {
  it('is the one given while mounted, and pink again once unmounted', () => {
    const { unmount } = renderHook(() => useDocumentPrimary('green'));
    expect(primary()).toBe('green');

    unmount();
    expect(primary()).toBe('pink');
  });

  it('follows the agent of the route, and is pink everywhere else', () => {
    agents.data = [GARDENER];

    const onAgent = renderHook(() => useRoutePrimary(), { wrapper: inRoute('/agents/gardener') });
    expect(onAgent.result.current).toBe('green');
    onAgent.unmount();

    const onArtemis = renderHook(() => useRoutePrimary(), {
      wrapper: inRoute('/conversations/roses'),
    });
    expect(onArtemis.result.current).toBe('pink');
  });

  it('is pink on an agent route whose agent is not (yet) known', () => {
    const { result } = renderHook(() => useRoutePrimary(), {
      wrapper: inRoute('/agents/unknown'),
    });

    expect(result.current).toBe('pink');
  });
});
