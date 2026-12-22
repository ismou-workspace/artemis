import { type StubbedRoutes, stubFetch } from '@ismou-workspace/app-client/testing';
import { ARTEMIS_API_PATHS, type Skill } from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SkillList } from '../../../src/features/settings/skill-list';

const skillPath = (skillId: string) => fillPath(ARTEMIS_API_PATHS.skill, { skillId });

/** Artemis's skills routes, answering with `skills`; every other answer as given. */
function stubSkills(skills: Skill[], routes: StubbedRoutes = {}) {
  return stubFetch({ [`GET ${ARTEMIS_API_PATHS.skills}`]: () => Response.json(skills), ...routes });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const skillOf = (name: string, enabled: boolean): Skill => ({
  id: `skill-${name}`,
  name,
  description: `How ${name} is done.`,
  enabled,
  updatedAt: new Date(0).toISOString(),
});

function renderList() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return render(<SkillList />, { wrapper });
}

/** Removes a skill from its menu. */
async function removeFromMenu(name: string) {
  fireEvent.click(await screen.findByRole('button', { name: `Actions for ${name}` }));
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }));
}

describe('the skills list', () => {
  it('lists the account’s skills, the ones turned off marked', async () => {
    stubSkills([skillOf('invoices', true), skillOf('letters', false)]);
    renderList();

    expect(await screen.findByText('invoices')).toBeTruthy();
    expect(screen.getByText('How letters is done.')).toBeTruthy();
    expect(screen.getAllByText('Off')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Turn invoices off' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Turn letters on' })).toBeTruthy();
  });

  it('turns a skill off and removes one', async () => {
    const changed: unknown[] = [];
    let removed = false;
    stubSkills([skillOf('invoices', true)], {
      [`PATCH ${skillPath('skill-invoices')}`]: ({ init }) => {
        changed.push(JSON.parse(String(init?.body)));
        return Response.json(skillOf('invoices', false));
      },
      [`DELETE ${skillPath('skill-invoices')}`]: () => {
        removed = true;
        return new Response(null, { status: 204 });
      },
    });
    renderList();

    fireEvent.click(await screen.findByRole('button', { name: 'Turn invoices off' }));
    await waitFor(() => expect(changed).toEqual([{ enabled: false }]));

    await removeFromMenu('invoices');
    await waitFor(() => expect(removed).toBe(true));
  });

  it('shows why a skill couldn’t be removed', async () => {
    stubSkills([skillOf('invoices', true)], {
      [`DELETE ${skillPath('skill-invoices')}`]: () =>
        Response.json({ error: { message: 'Melious is unreachable.' } }, { status: 502 }),
    });
    renderList();

    await removeFromMenu('invoices');
    expect(await screen.findByText('The skill could not be removed')).toBeTruthy();
  });

  it('says when there is none yet', async () => {
    stubSkills([]);
    renderList();
    expect(await screen.findByText('You have no skills yet')).toBeTruthy();
  });
});
