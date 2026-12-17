import { describe, expect, it } from 'vitest';
import { reactionOf } from '../src/client/answer-reaction.ts';
import { segmentsOf, sentMessageOf, textOf } from '../src/client/message-parts.ts';
import { type ArtemisUIMessagePart, ReactionInputSchema } from '../src/index.ts';

const text = (value: string) => ({ type: 'text', text: value }) as ArtemisUIMessagePart;

/** A reaction given with `react`, its input given whole. */
const react = (emoji: string, state = 'input-available') =>
  ({
    type: 'tool-react',
    toolCallId: `react-${emoji}`,
    state,
    input: { emoji },
  }) as unknown as ArtemisUIMessagePart;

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
  it('is the emoji of the answer’s react call, once its input came whole', () => {
    expect(reactionOf([react('😂')])).toBe('😂');
    expect(reactionOf([react('😂', 'input-streaming')])).toBeUndefined();
  });

  it('takes the last react call of the answer', () => {
    expect(reactionOf([react('😂'), search, react('🔥')])).toBe('🔥');
  });

  it('takes one emoji, however it is built: a skin tone, a family, a flag', () => {
    for (const emoji of ['👍🏽', '👨‍👩‍👧', '🇫🇷', '❤️', '1️⃣']) {
      expect(reactionOf([react(emoji)])).toBe(emoji);
    }
  });

  it('is no reaction without a react call, nor with a text that is not one emoji', () => {
    expect(reactionOf([text('😂')])).toBeUndefined();
    expect(reactionOf([search, text('Ha.')])).toBeUndefined();
    expect(reactionOf([react('Nice 😂')])).toBeUndefined();
    expect(reactionOf([react('😂😂')])).toBeUndefined();
    expect(reactionOf([react('')])).toBeUndefined();
  });
});

describe('ReactionInputSchema', () => {
  it('takes one emoji alone, trimmed, and nothing else', () => {
    expect(ReactionInputSchema.parse({ emoji: '  😂 ' }).emoji).toBe('😂');
    expect(ReactionInputSchema.safeParse({ emoji: 'Nice 😂' }).success).toBe(false);
    expect(ReactionInputSchema.safeParse({ emoji: '1' }).success).toBe(false);
    expect(ReactionInputSchema.safeParse({}).success).toBe(false);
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
