import { describe, expect, it } from 'vitest';
import { pendingSteersOf } from '../src/client/steers.ts';
import type { ArtemisUIMessagePart } from '../src/index.ts';

const queued = (id: string, text: string) =>
  ({ type: 'data-queued', id, data: { id, text, fileIds: [], entities: [], at: '' } }) as never;

const taken = (id: string) =>
  ({ type: 'data-steer', data: { id, text: '', fileIds: [], entities: [], at: '' } }) as never;

const sent = (id: string, text: string) => ({ id, text, files: 0 });

describe('the messages waiting for an answer to take them', () => {
  it('shows what was just sent, before the server tells of it', () => {
    expect(pendingSteersOf([sent('a', 'Also this')], [])).toEqual([sent('a', 'Also this')]);
  });

  it('shows each once, those sent from elsewhere too', () => {
    const parts: ArtemisUIMessagePart[] = [queued('b', 'From my phone'), queued('a', 'Also this')];
    expect(pendingSteersOf([sent('a', 'Also this')], parts).map(({ id }) => id)).toEqual([
      'b',
      'a',
    ]);
  });

  it('forgets one the answer took in', () => {
    expect(
      pendingSteersOf([sent('a', 'Also this')], [queued('a', 'Also this'), taken('a')]),
    ).toEqual([]);
  });
});
