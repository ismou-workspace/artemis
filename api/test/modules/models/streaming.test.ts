import type { TextStreamPart, ToolSet } from 'ai';
import { describe, expect, it } from 'vitest';
import { ModelStream } from '../../../src/modules/models/language-engine';
import { AnthropicProvider } from '../../../src/modules/models/providers/anthropic.provider';
import { MistralProvider } from '../../../src/modules/models/providers/mistral.provider';

type Part = TextStreamPart<ToolSet>;

async function* partsOf(parts: unknown[]): AsyncGenerator<Part> {
  for (const part of parts) yield part as Part;
}

const finish = {
  type: 'finish-step',
  finishReason: 'stop',
  rawFinishReason: 'stop',
  usage: { inputTokens: 1, outputTokens: 1, inputTokenDetails: {} },
};

async function eventsOf(parts: unknown[], merge: boolean) {
  // A provider that signs its reasoning keeps its blocks apart; the others' are merged.
  const provider = merge ? new MistralProvider() : new AnthropicProvider();
  const stream = new ModelStream(partsOf(parts), provider, new AbortController().signal);
  const events = [];
  for await (const event of stream) events.push(event);
  return { events, message: await stream.finalMessage() };
}

describe('the blocks of an answer', () => {
  const split = [
    { type: 'reasoning-start', id: '0' },
    { type: 'reasoning-delta', id: '0', text: 'Let me ' },
    { type: 'reasoning-end', id: '0' },
    { type: 'reasoning-start', id: '1' },
    { type: 'reasoning-delta', id: '1', text: 'think.' },
    { type: 'reasoning-end', id: '1' },
    { type: 'text-start', id: '0' },
    { type: 'text-delta', id: '0', text: 'Hello' },
    { type: 'text-end', id: '0' },
    { type: 'text-start', id: '0' },
    { type: 'text-delta', id: '0', text: ' world' },
    { type: 'text-end', id: '0' },
    finish,
  ];

  it('are one when a provider that signs nothing splits what it says, each ended once', async () => {
    const { events, message } = await eventsOf(split, true);

    expect(message.content).toMatchObject([
      { type: 'thinking', thinking: 'Let me think.' },
      { type: 'text', text: 'Hello world' },
    ]);
    expect(events.filter(({ type }) => type === 'content_block_start')).toHaveLength(2);
    const stops = events.filter(({ type }) => type === 'content_block_stop');
    expect(stops).toMatchObject([{ index: 0 }, { index: 1 }]);
    // Never a delta after the end of its block.
    const stoppedAt = events.findIndex((event) => event.type === 'content_block_stop');
    expect(
      events
        .slice(stoppedAt)
        .filter((event) => event.type === 'content_block_delta' && event.index === 0),
    ).toHaveLength(0);
  });

  it('stay as they came when the provider signs its reasoning', async () => {
    const { message } = await eventsOf(split, false);

    expect(message.content.map((block) => block.type)).toEqual([
      'thinking',
      'thinking',
      'text',
      'text',
    ]);
  });

  it('send no delta for nothing: a signature comes as an empty one', async () => {
    const { events, message } = await eventsOf(
      [
        { type: 'reasoning-start', id: '0' },
        { type: 'reasoning-delta', id: '0', text: 'Hmm.' },
        {
          type: 'reasoning-delta',
          id: '0',
          text: '',
          providerMetadata: { anthropic: { signature: 'sig' } },
        },
        { type: 'reasoning-end', id: '0' },
        { type: 'text-start', id: '1' },
        { type: 'text-delta', id: '1', text: '' },
        { type: 'text-delta', id: '1', text: 'Hi' },
        { type: 'text-end', id: '1' },
        finish,
      ],
      false,
    );

    expect(events.filter(({ type }) => type === 'content_block_delta')).toHaveLength(2);
    expect(message.content[0]).toMatchObject({ thinking: 'Hmm.', signature: 'sig' });
  });
});

describe('a provider’s list of models', () => {
  it('is asked once for a key, not at every first message', async () => {
    let asked = 0;
    const provider = new MistralProvider((async () => {
      asked += 1;
      return Response.json({ data: [{ id: 'mistral-5-flash' }] });
    }) as typeof fetch);

    const first = await provider.models('key-a');
    await provider.models('key-a');
    await provider.models('key-b');

    expect(first.map(({ id }) => id)).toEqual(['mistral-5-flash']);
    expect(asked).toBe(2);
  });

  it('is the region’s own when inference is kept to one', async () => {
    const asked: string[] = [];
    const provider = new MistralProvider((async (url: string) => {
      asked.push(String(url));
      return Response.json({ data: [{ id: 'mistral-5-flash' }] });
    }) as typeof fetch);

    await provider.models('key-a');
    await provider.models('key-a', undefined, 'us');

    expect(asked).toEqual([
      'https://api.mistral.ai/v1/models',
      'https://api.us.mistral.ai/v1/models',
    ]);
  });

  it('is asked again soon when it could not be read', async () => {
    let asked = 0;
    const provider = new MistralProvider((async () => {
      asked += 1;
      return new Response('no', { status: 503 });
    }) as typeof fetch);

    await provider.models('key');
    await provider.models('key');

    expect(asked).toBe(2);
  });
});
