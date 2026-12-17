import { describe, expect, it } from 'vitest';
import { reactionOf } from '../src/client/answer-reaction.ts';
import { segmentsOf, sentMessageOf, textOf } from '../src/client/message-parts.ts';
import type { ArtemisUIMessagePart } from '../src/index.ts';

const text = (value: string) => ({ type: 'text', text: value }) as ArtemisUIMessagePart;

/** A message sent with `send_message`, its input given whole. */
const sent = (value: string, state = 'input-available') =>
  ({
    type: 'tool-send_message',
    toolCallId: `message-${value.length}`,
    state,
    input: { text: value },
  }) as unknown as ArtemisUIMessagePart;

const search = {
  type: 'tool-web_search',
  toolCallId: 'search-1',
  input: { query: 'weather' },
  providerExecuted: true,
  state: 'output-available',
  output: { output: null, exitCode: null, sources: [], files: [], error: null },
} as unknown as ArtemisUIMessagePart;

describe('reactionOf', () => {
  it('reacts with a finished answer that opens with one emoji alone', () => {
    expect(reactionOf(segmentsOf([text('😂')]), false)).toBe('😂');
    expect(reactionOf(segmentsOf([text('😂\n\nHa, indeed.')]), true)).toBe('😂');
  });

  it('waits for the emoji to be complete while the answer runs', () => {
    expect(reactionOf(segmentsOf([text('😂')]), true)).toBeUndefined();
    expect(reactionOf(segmentsOf([text('😂'), search]), true)).toBe('😂');
  });

  it('takes one emoji, however it is built: a skin tone, a family, a flag', () => {
    for (const emoji of ['👍🏽', '👨‍👩‍👧', '🇫🇷', '❤️', '1️⃣']) {
      expect(reactionOf(segmentsOf([text(emoji)]), false)).toBe(emoji);
    }
  });

  it('is no reaction when the first message has words, or more than one emoji', () => {
    expect(reactionOf(segmentsOf([text('Nice 😂')]), false)).toBeUndefined();
    expect(reactionOf(segmentsOf([text('😂😂')]), false)).toBeUndefined();
    expect(reactionOf(segmentsOf([text('1')]), false)).toBeUndefined();
    expect(reactionOf(segmentsOf([text('Hello.\n\n😂')]), false)).toBeUndefined();
  });

  it('is no reaction when the answer opens with a step, not a message', () => {
    expect(reactionOf(segmentsOf([search, text('😂')]), false)).toBe('😂');
    expect(reactionOf(segmentsOf([search]), false)).toBeUndefined();
  });

  it('reads a message sent with send_message the same way', () => {
    expect(reactionOf(segmentsOf([sent('🔥')]), false)).toBe('🔥');
    expect(reactionOf(segmentsOf([sent('🔥', 'input-streaming')]), true)).toBeUndefined();
  });
});

describe('send_message', () => {
  it('reads as a message of the answer, its text in a bubble of its own', () => {
    const parts = [
      text('Let me check.'),
      search,
      sent('Found it, one moment.'),
      text('It is 5°C.'),
    ];
    expect(segmentsOf(parts)).toEqual([
      { kind: 'text', start: 0, text: 'Let me check.' },
      { kind: 'activity', start: 1, parts: [search] },
      {
        kind: 'text',
        start: 2,
        text: '\n\nFound it, one moment.\n\nIt is 5°C.',
      },
    ]);
    expect(textOf(parts)).toBe('Let me check.\n\nFound it, one moment.\n\nIt is 5°C.');
  });

  it('says nothing until its input came whole, nor when it is empty', () => {
    expect(sentMessageOf(sent('Hi.', 'input-streaming') as never)).toBeUndefined();
    expect(sentMessageOf(sent('   ') as never)).toBeUndefined();
    expect(sentMessageOf(sent('  Hi.  ') as never)).toBe('Hi.');
  });
});
