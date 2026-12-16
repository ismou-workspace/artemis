import type { ArtemisUIMessagePart } from '@ismou-workspace/artemis-contracts';
import { describe, expect, it } from 'vitest';
import {
  type PendingSteer,
  steerTextsOf,
  unarrivedSteers,
} from '../../../src/features/chat/pending-steers';

const steer = (key: string, text: string): PendingSteer => ({ key, text });

describe('the steers an answer has not taken in yet', () => {
  it('keeps every pending steer while the answer holds none', () => {
    const pending = [steer('a', 'Also the garden'), steer('b', 'And the roses')];
    expect(unarrivedSteers(pending, [])).toEqual(pending);
  });

  it('drops a pending steer once the answer holds one of its text', () => {
    const pending = [steer('a', 'Also the garden'), steer('b', 'And the roses')];
    expect(unarrivedSteers(pending, ['Also the garden'])).toEqual([steer('b', 'And the roses')]);
  });

  it('lets each steer of the answer take one pending steer, by its text, once', () => {
    const pending = [steer('a', 'ok'), steer('b', 'ok')];
    expect(unarrivedSteers(pending, ['ok'])).toEqual([steer('b', 'ok')]);
    expect(unarrivedSteers(pending, ['ok', 'ok'])).toEqual([]);
  });

  it('takes in steers out of order, as another tab may send them', () => {
    const pending = [steer('a', 'first'), steer('b', 'second')];
    expect(unarrivedSteers(pending, ['second'])).toEqual([steer('a', 'first')]);
  });

  it('reads the texts of the steer parts of an answer, trimmed as the server keeps them', () => {
    const parts = [
      { type: 'text', text: 'Here.' },
      { type: 'data-steer', data: { text: ' Also the garden ' } },
    ] as unknown as ArtemisUIMessagePart[];
    expect(steerTextsOf(parts)).toEqual(['Also the garden']);
  });
});
