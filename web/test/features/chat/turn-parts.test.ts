import { describe, expect, it } from 'vitest';
import { applyTurnEvent } from '../../../src/features/chat/turn-parts';

const untimed = { startedAt: null, endedAt: null } as const;

const searching = {
  ...untimed,
  kind: 'tool',
  id: 'toolu_1',
  tool: 'web_search',
  input: { query: 'Babbage' },
  status: 'running',
  result: null,
} as const;

describe('an answer being written', () => {
  it('grows from its events: parts started, text added, parts replaced', () => {
    let parts = applyTurnEvent([], {
      type: 'part',
      index: 0,
      part: { ...untimed, kind: 'thinking', text: '' },
    });
    parts = applyTurnEvent(parts, { type: 'delta', index: 0, text: 'Search ' });
    parts = applyTurnEvent(parts, { type: 'delta', index: 0, text: 'first.' });
    parts = applyTurnEvent(parts, { type: 'part', index: 1, part: searching });
    parts = applyTurnEvent(parts, {
      type: 'part',
      index: 1,
      part: { ...searching, status: 'done' },
    });

    expect(parts).toEqual([
      { ...untimed, kind: 'thinking', text: 'Search first.' },
      { ...searching, status: 'done' },
    ]);
  });

  it('keeps its parts as they are for text where none goes, and for other events', () => {
    const parts = [searching];
    expect(applyTurnEvent(parts, { type: 'delta', index: 0, text: 'lost' })).toBe(parts);
    expect(applyTurnEvent(parts, { type: 'delta', index: 3, text: 'lost' })).toBe(parts);
    expect(applyTurnEvent(parts, { type: 'title', title: 'Babbage' })).toBe(parts);
  });
});
