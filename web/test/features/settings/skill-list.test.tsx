import type { Skill } from '@ismou-workspace/artemis-contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { deleteSkill, fetchSkills, setSkillEnabled } from '../../../src/api/skills.api';
import { SkillList } from '../../../src/features/settings/skill-list';

vi.mock('../../../src/api/skills.api', () => ({
  fetchSkills: vi.fn(),
  setSkillEnabled: vi.fn(),
  deleteSkill: vi.fn(),
  uploadSkill: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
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

describe('the skills list', () => {
  it('lists the account’s skills, the ones turned off marked', async () => {
    vi.mocked(fetchSkills).mockResolvedValue([
      skillOf('invoices', true),
      skillOf('letters', false),
    ]);
    renderList();

    expect(await screen.findByText('invoices')).toBeTruthy();
    expect(screen.getByText('How letters is done.')).toBeTruthy();
    expect(screen.getAllByText('Off')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Turn invoices off' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Turn letters on' })).toBeTruthy();
  });

  it('turns a skill off and removes one', async () => {
    vi.mocked(fetchSkills).mockResolvedValue([skillOf('invoices', true)]);
    vi.mocked(setSkillEnabled).mockResolvedValue(skillOf('invoices', false));
    vi.mocked(deleteSkill).mockResolvedValue(undefined);
    renderList();

    fireEvent.click(await screen.findByRole('button', { name: 'Turn invoices off' }));
    await waitFor(() => expect(setSkillEnabled).toHaveBeenCalledWith('skill-invoices', false));

    fireEvent.click(screen.getByRole('button', { name: 'Remove invoices' }));
    await waitFor(() =>
      expect(deleteSkill).toHaveBeenCalledWith('skill-invoices', expect.anything()),
    );
  });

  it('shows why a skill couldn’t be removed', async () => {
    vi.mocked(fetchSkills).mockResolvedValue([skillOf('invoices', true)]);
    vi.mocked(deleteSkill).mockRejectedValue(new Error('Claude is unreachable.'));
    renderList();

    fireEvent.click(await screen.findByRole('button', { name: 'Remove invoices' }));
    expect(await screen.findByText('The skill could not be removed')).toBeTruthy();
  });

  it('says when there is none yet', async () => {
    vi.mocked(fetchSkills).mockResolvedValue([]);
    renderList();
    expect(await screen.findByText('You have no skills yet')).toBeTruthy();
  });
});
