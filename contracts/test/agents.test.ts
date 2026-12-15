import { describe, expect, it } from 'vitest';
import {
  AGENT_COLORS,
  AGENT_FORMS,
  AgentInputSchema,
  AgentSchema,
  MAX_AGENT_NAME_LENGTH,
} from '../src/agents.ts';
import { SearchResultsSchema } from '../src/search.ts';

const input = { name: 'Planner', color: 'blue', form: 'round' };

describe('the agent input schema', () => {
  it('trims the name, and takes a colour and a form of the lists', () => {
    expect(AgentInputSchema.parse({ ...input, name: '  Planner  ' })).toEqual({
      ...input,
      instructions: '',
    });
  });

  it('refuses an empty or too long name, a colour outside the palette, and an unknown form', () => {
    expect(AgentInputSchema.safeParse({ ...input, name: ' ' }).success).toBe(false);
    expect(
      AgentInputSchema.safeParse({ ...input, name: 'x'.repeat(MAX_AGENT_NAME_LENGTH + 1) }).success,
    ).toBe(false);
    expect(AgentInputSchema.safeParse({ ...input, color: 'pink' }).success).toBe(false);
    expect(AgentInputSchema.safeParse({ ...input, form: 'hexagon' }).success).toBe(false);
  });

  it('leaves pink to Artemis itself, and keeps the forms in one list of unique ids', () => {
    expect(AGENT_COLORS).not.toContain('pink');
    const ids = AGENT_FORMS.map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('the agent schema', () => {
  it('reads an agent with its conversation state', () => {
    const agent = {
      id: 'agent-1',
      ...input,
      instructions: 'Plan the week.',
      conversationId: 'conversation-1',
      running: false,
      unread: true,
      updatedAt: '2026-12-15T10:00:00.000Z',
    };
    expect(AgentSchema.parse(agent)).toEqual(agent);
  });
});

describe('the search results', () => {
  it('group agents first, with their own items', () => {
    const agent = {
      id: 'agent-1',
      ...input,
      instructions: 'Plan the week.',
      conversationId: 'conversation-1',
      running: false,
      unread: false,
      updatedAt: '2026-12-15T10:00:00.000Z',
    };
    const results = SearchResultsSchema.parse({
      groups: [{ kind: 'agents', total: 1, items: [agent] }],
    });
    expect(results.groups[0]).toEqual({ kind: 'agents', total: 1, items: [agent] });
    expect(SearchResultsSchema.safeParse({ groups: [{ kind: 'projects' }] }).success).toBe(false);
  });
});
