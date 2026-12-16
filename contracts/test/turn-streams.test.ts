import { createQueryClient } from '@ismou-workspace/app-client';
import { stubFetch } from '@ismou-workspace/app-client/testing';
import { fillPath } from '@ismou-workspace/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTurnStreams, RELEASE_GRACE_MS } from '../src/client/turn-streams.ts';
import { conversationQueryKeys } from '../src/client/use-conversations.ts';
import {
  ARTEMIS_API_PATHS,
  ARTEMIS_METADATA_KEY,
  type ArtemisUIMessage,
  type ArtemisUIMessageChunk,
  type MessageMetadata,
  partTiming,
  type Wait,
} from '../src/index.ts';

const CONVERSATION = '7d1f0e9c-3f4b-4a55-9b1e-5d8f2c6a7b10';

const TURNS = fillPath(ARTEMIS_API_PATHS.turns, { conversationId: CONVERSATION });
const TURN = fillPath(ARTEMIS_API_PATHS.turn, { conversationId: CONVERSATION });

const BABBAGE = 'https://example.org/babbage';

const METADATA: MessageMetadata = {
  parentId: 'person',
  versionIds: ['answer'],
  createdAt: '2026-12-06T10:00:00.000Z',
  model: 'glm-5.3-flash',
  status: 'running',
  error: null,
  promptTokens: null,
};

const timing = (startedAt: string | null, endedAt: string | null) => ({
  [ARTEMIS_METADATA_KEY]: { startedAt, endedAt },
});

const WAIT: Wait = {
  kind: 'confirmation',
  id: 'wait-1',
  toolUseId: 'toolu_1',
  expiresAt: '2026-12-06T10:10:00.000Z',
  change: {
    operation: 'delete',
    type: 'calendar.event',
    typeNames: { en: 'Event' },
    title: 'Dentist',
    providerName: 'Calendar',
    fields: [],
  },
};

/** An answer as Artemis streams it: thinking, a search, a text citing what it found. */
const CHUNKS: ArtemisUIMessageChunk[] = [
  { type: 'start', messageId: 'answer', messageMetadata: METADATA },
  {
    type: 'reasoning-start',
    id: 'answer-0',
    providerMetadata: timing('2026-12-06T10:00:01Z', null),
  },
  { type: 'reasoning-delta', id: 'answer-0', delta: 'Search ' },
  { type: 'reasoning-delta', id: 'answer-0', delta: 'first.' },
  {
    type: 'reasoning-end',
    id: 'answer-0',
    providerMetadata: timing('2026-12-06T10:00:01Z', '2026-12-06T10:00:03Z'),
  },
  {
    type: 'tool-input-start',
    toolCallId: 'srvtoolu_1',
    toolName: 'web_search',
    providerExecuted: true,
    providerMetadata: timing('2026-12-06T10:00:03Z', null),
  },
  {
    type: 'tool-input-available',
    toolCallId: 'srvtoolu_1',
    toolName: 'web_search',
    input: { query: 'Babbage' },
    providerExecuted: true,
    providerMetadata: timing('2026-12-06T10:00:03Z', null),
  },
  { type: 'data-wait', id: 'wait-1', data: { wait: WAIT, open: true } },
  { type: 'data-wait', id: 'wait-1', data: { wait: WAIT, open: false } },
  {
    type: 'tool-output-available',
    toolCallId: 'srvtoolu_1',
    output: { output: null, exitCode: null, sources: [], files: [], error: null },
    providerExecuted: true,
    providerMetadata: timing(null, '2026-12-06T10:00:05Z'),
  },
  { type: 'data-title', data: { title: 'Babbage' }, transient: true },
  { type: 'text-start', id: 'answer-2' },
  { type: 'text-delta', id: 'answer-2', delta: 'Babbage designed it.' },
  { type: 'text-end', id: 'answer-2' },
  { type: 'source-url', sourceId: BABBAGE, url: BABBAGE, title: 'Charles Babbage' },
  { type: 'finish', messageMetadata: { ...METADATA, status: 'complete', promptTokens: 1200 } },
];

const encoder = new TextEncoder();

/** Server-sent events of these chunks; ended with `[DONE]`, unless it goes on. */
function eventStream(chunks: readonly ArtemisUIMessageChunk[], { ends = true } = {}) {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(': still writing\n\n'));
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\n`));
      }
      if (!ends) return;
      controller.enqueue(encoder.encode('data: [DONE]\n\n'));
      controller.close();
    },
  });
  return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } });
}

/** The answers followed, each state they went through. */
function followed() {
  const queryClient = createQueryClient();
  const invalidated = vi.spyOn(queryClient, 'invalidateQueries');
  const streams = createTurnStreams(queryClient);
  const answers: ArtemisUIMessage[] = [];
  streams.subscribe(CONVERSATION, () => {
    const answer = streams.get(CONVERSATION)?.answer;
    if (answer) answers.push(answer);
  });
  const refreshed = (queryKey: readonly unknown[]) =>
    invalidated.mock.calls.some(([filters]) => filters?.queryKey?.join() === queryKey.join());
  return { streams, answers, refreshed };
}

/** Until the conversation's answer is let go. */
async function untilEnded(streams: ReturnType<typeof createTurnStreams>) {
  await vi.waitFor(() => expect(streams.get(CONVERSATION)).toBeUndefined());
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the answers a page follows', () => {
  it('sends what is written meanwhile as a steer: it opens no stream of its own', async () => {
    const fetch = stubFetch({ [`POST ${TURNS}`]: () => new Response(null, { status: 204 }) });
    const { streams } = followed();

    await streams.send(CONVERSATION, { kind: 'steer', text: 'Also the date?' });

    expect(JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))).toEqual({
      kind: 'steer',
      text: 'Also the date?',
    });
    expect(streams.get(CONVERSATION)).toBeUndefined();
  });

  it('folds an answer sent from its stream, then reads the conversation again', async () => {
    const fetch = stubFetch({ [`POST ${TURNS}`]: () => eventStream(CHUNKS) });
    const { streams, answers, refreshed } = followed();

    await streams.send(CONVERSATION, { kind: 'message', parentId: null, text: 'Who?' });
    expect(streams.get(CONVERSATION)?.sent).toBe(true);
    await untilEnded(streams);

    expect(JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))).toMatchObject({ text: 'Who?' });
    const answer = answers.at(-1);
    expect(answer?.id).toBe('answer');
    expect(answer?.metadata).toMatchObject({ status: 'complete', promptTokens: 1200 });
    const [thought, search, wait, text, source] = answer?.parts ?? [];
    expect(thought).toMatchObject({ type: 'reasoning', text: 'Search first.', state: 'done' });
    expect(thought && partTiming(thought)).toEqual({
      startedAt: '2026-12-06T10:00:01Z',
      endedAt: '2026-12-06T10:00:03Z',
    });
    expect(search).toMatchObject({ type: 'tool-web_search', state: 'output-available' });
    expect(search && partTiming(search)).toEqual({
      startedAt: '2026-12-06T10:00:03Z',
      endedAt: '2026-12-06T10:00:05Z',
    });
    // A wait opened, then closed: the same part.
    expect(wait).toEqual({ type: 'data-wait', id: 'wait-1', data: { wait: WAIT, open: false } });
    expect(
      answers.some((each) =>
        each.parts.some((part) => part.type === 'data-wait' && part.data.open),
      ),
    ).toBe(true);
    expect(text).toMatchObject({ type: 'text', text: 'Babbage designed it.' });
    expect(source).toMatchObject({ type: 'source-url', url: BABBAGE });
    // The title came: the list shows it; the answer ended: the conversation holds it whole.
    expect(refreshed(conversationQueryKeys.list())).toBe(true);
    expect(refreshed(conversationQueryKeys.detail(CONVERSATION))).toBe(true);
  });

  it('follows an answer being written from its start, or reads the conversation when none is', async () => {
    stubFetch({ [`GET ${TURN}`]: () => eventStream(CHUNKS.slice(0, 4), { ends: false }) });
    const { streams } = followed();
    const release = streams.keep(CONVERSATION);

    streams.follow(CONVERSATION);
    await vi.waitFor(() =>
      expect(streams.get(CONVERSATION)?.answer?.parts).toEqual([
        expect.objectContaining({ type: 'reasoning', text: 'Search first.', state: 'streaming' }),
      ]),
    );
    expect(streams.get(CONVERSATION)?.sent).toBe(false);
    release();

    stubFetch({ [`GET ${TURN}`]: () => new Response(null, { status: 204 }) });
    const ended = followed();
    ended.streams.follow(CONVERSATION);
    await untilEnded(ended.streams);
    expect(ended.answers).toEqual([]);
    expect(ended.refreshed(conversationQueryKeys.detail(CONVERSATION))).toBe(true);
  });

  it('lets a stream go once no page keeps its conversation', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let signal: AbortSignal | null | undefined;
    stubFetch({
      [`GET ${TURN}`]: ({ init }) => {
        signal = init?.signal;
        return eventStream(CHUNKS.slice(0, 2), { ends: false });
      },
    });
    const { streams } = followed();
    const release = streams.keep(CONVERSATION);
    streams.follow(CONVERSATION);

    await vi.advanceTimersByTimeAsync(RELEASE_GRACE_MS * 2);
    expect(streams.get(CONVERSATION)).toBeDefined();

    release();
    // Another page taking it up in time keeps it.
    await vi.advanceTimersByTimeAsync(RELEASE_GRACE_MS / 2);
    const again = streams.keep(CONVERSATION);
    await vi.advanceTimersByTimeAsync(RELEASE_GRACE_MS * 2);
    expect(streams.get(CONVERSATION)).toBeDefined();

    again();
    await vi.advanceTimersByTimeAsync(RELEASE_GRACE_MS);
    expect(streams.get(CONVERSATION)).toBeUndefined();
    expect(signal?.aborted).toBe(true);
  });
});
