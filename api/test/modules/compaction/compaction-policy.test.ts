import { describe, expect, it } from 'vitest';
import {
  COMPACTION,
  clearStaleSteps,
  cutOf,
  estimateMessagesTokens,
  fullTurnsOf,
  promptEstimate,
} from '../../../src/modules/compaction/compaction-policy';
import type { AnswerStep } from '../../../src/modules/conversations/message-content';
import { answerRecord, linearPath, personRecord } from './compaction-fixtures';

describe('full turns of a path', () => {
  it('pairs each person message with its answer, and leaves out an answer still written', () => {
    const path = [
      personRecord('p1', null, 'one'),
      answerRecord('a1', 'p1', 'one'),
      personRecord('p2', 'a1', 'two'),
      answerRecord('a2', 'p2', 'two', 'running'),
    ];
    const turns = fullTurnsOf(path);
    expect(turns.map((turn) => turn.person.id)).toEqual(['p1']);
  });

  it('counts a stopped answer as a full turn', () => {
    const path = [personRecord('p1', null, 'one'), answerRecord('a1', 'p1', 'one', 'stopped')];
    expect(fullTurnsOf(path)).toHaveLength(1);
  });
});

describe('cutting a span of turns', () => {
  it('has nothing to compact with a single full turn', () => {
    const turns = fullTurnsOf(linearPath(1, 200_000));
    expect(cutOf(turns)).toBeUndefined();
  });

  it('always keeps the newest full turn, and compacts the turns before the tail', () => {
    const turns = fullTurnsOf(linearPath(6, 40_000));
    const cut = cutOf(turns);
    expect(cut).toBeDefined();
    const newest = turns.at(-1)?.person.id;
    expect(cut?.some((turn) => turn.person.id === newest)).toBe(false);
    // The tail is the newest turn, plus older turns until it reaches the keep size.
    const tailTokens = turns.slice(cut?.length ?? 0).reduce((sum, turn) => sum + turn.tokens, 0);
    expect(tailTokens).toBeGreaterThanOrEqual(COMPACTION.keepTokens);
  });

  it('refuses a chunk smaller than the minimum', () => {
    const turns = fullTurnsOf(linearPath(2, 2_000));
    expect(cutOf(turns)).toBeUndefined();
  });

  it('caps a chunk at the largest span of turns that fits', () => {
    const turns = fullTurnsOf(linearPath(12, 120_000));
    const cut = cutOf(turns) ?? [];
    const size = cut.reduce((sum, turn) => sum + turn.tokens, 0);
    expect(cut.length).toBeGreaterThan(0);
    expect(size).toBeLessThanOrEqual(COMPACTION.capChunkTokens);
  });
});

describe('the prompt estimate', () => {
  it('adds the turns, the shown summaries and the overhead of the prompt', () => {
    const turns = fullTurnsOf(linearPath(2, 3_000));
    const turnTokens = turns.reduce((sum, turn) => sum + turn.tokens, 0);
    expect(promptEstimate(turns, 100)).toBe(turnTokens + 100 + COMPACTION.promptOverheadTokens);
  });
});

describe('clearing stale tool results', () => {
  const step = (resultText: string): AnswerStep => ({
    blocks: [],
    results: [{ type: 'tool_result', tool_use_id: 'call', content: resultText }],
    outputs: {},
    times: [],
  });

  it('clears all but the newest requests, and keeps their call ids', () => {
    const steps = [step('first result'), step('second result'), step('third result')];
    const cleared = clearStaleSteps(steps, 2);
    const contents = cleared.map((entry) => entry.results[0]?.content);
    expect(contents[0]).toContain('cleared');
    expect(contents[0]).toContain('12 characters');
    expect(contents[1]).toBe('second result');
    expect(contents[2]).toBe('third result');
    expect(cleared[0]?.results[0]?.tool_use_id).toBe('call');
  });

  it('does not change the steps it is given', () => {
    const steps = [step('kept'), step('latest')];
    clearStaleSteps(steps, 1);
    expect(steps[0]?.results[0]?.content).toBe('kept');
  });
});

describe('the size of messages', () => {
  it('counts a picture as an allowance, not by its base64 text', () => {
    const huge = 'A'.repeat(5_000_000);
    const withPicture = estimateMessagesTokens([
      {
        content: [
          { type: 'image', source: { type: 'base64', media_type: 'image/png', data: huge } },
        ],
      },
    ]);
    expect(withPicture).toBeLessThan(10_000);
  });

  it('counts text by its characters', () => {
    expect(estimateMessagesTokens([{ content: 'x'.repeat(300) }])).toBe(100);
  });
});

describe('cutting around a large turn', () => {
  it('keeps out of the tail a large older turn that does not fit beside the newest', () => {
    // An older turn of about 20k tokens, a newest one of about 1k: the older one overshoots the tail.
    const turns = fullTurnsOf([
      ...linearPath(1, 60_000),
      ...linearPath(1, 3_000).map((record) => ({ ...record, id: `${record.id}-new` })),
    ]);
    const cut = cutOf(turns);
    expect(cut?.length).toBe(1);
    expect(cut?.[0]?.person.id).toBe('p1');
  });

  it('compacts a large turn that is no longer the newest, even when it is over the cap', () => {
    // Two small turns (under the minimum together), a large one, then a newest one.
    const small = linearPath(2, 1_000);
    const large = linearPath(1, 600_000).map((record) => ({ ...record, id: `${record.id}-large` }));
    const newest = linearPath(1, 3_000).map((record) => ({ ...record, id: `${record.id}-new` }));
    const cut = cutOf(fullTurnsOf([...small, ...large, ...newest]));
    expect(cut?.length).toBe(3);
    expect(cut?.some((turn) => turn.person.id === 'p1-large')).toBe(true);
  });
});
