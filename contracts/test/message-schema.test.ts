import { describe, expect, it } from 'vitest';
import { MessagePartSchema } from '../src/messages.ts';

describe('the message parts schema', () => {
  it('reads every kind of part a conversation holds', () => {
    const parts = [
      { type: 'text', text: 'Hello', state: 'done' },
      { type: 'reasoning', text: 'Thinking' },
      { type: 'source-url', sourceId: 's1', url: 'https://example.com' },
      { type: 'file', mediaType: 'image/png', url: '/api/files/1' },
      {
        type: 'tool-web_search',
        toolCallId: 'call-1',
        state: 'input-available',
        input: { query: 'weather' },
        providerExecuted: true,
      },
    ];

    for (const part of parts) expect(MessagePartSchema.parse(part)).toEqual(part);
  });

  it('refuses a tool Artemis does not have', () => {
    const part = { type: 'tool-unknown', toolCallId: 'call-1', state: 'input-available' };
    expect(MessagePartSchema.safeParse(part).success).toBe(false);
  });
});
