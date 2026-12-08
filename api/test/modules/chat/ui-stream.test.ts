import {
  type ArtemisUIMessage,
  type ArtemisUIMessageChunk,
  type MessageMetadata,
  TOOL_NAMES,
  type ToolResult,
  type Wait,
} from '@ismou-workspace/artemis-contracts';
import { readUIMessageStream } from 'ai';
import { describe, expect, it } from 'vitest';
import type { TurnEvent } from '../../../src/modules/chat/turn-registry';
import { createUIChunkWriter } from '../../../src/modules/chat/ui-stream';
import type { AssistantPart } from '../../../src/modules/conversations/answer-parts';

const METADATA: MessageMetadata = {
  parentId: 'person-1',
  versionIds: ['answer-1'],
  createdAt: '2026-12-08T10:00:00.000Z',
  model: 'claude-haiku-5-5',
  effort: 'medium',
  status: 'running',
  error: null,
  promptTokens: null,
};

const AT = '2026-12-08T10:00:01.000Z';
const LATER = '2026-12-08T10:00:02.000Z';
const BABBAGE = { title: 'Charles Babbage', url: 'https://example.org/babbage' };

const RESULT: ToolResult = {
  output: null,
  exitCode: null,
  sources: [BABBAGE],
  files: [],
  error: null,
};

const WAIT: Wait = {
  id: 'wait-1',
  toolUseId: 'toolu_1',
  expiresAt: '2026-12-08T10:10:00.000Z',
  kind: 'page-action',
  pageId: 'page-1',
  action: 'show_date',
  input: { date: '2026-12-08' },
};

const thinking = (text: string, endedAt: string | null = null): AssistantPart => ({
  kind: 'thinking',
  text,
  startedAt: AT,
  endedAt,
});

const text = (value: string, endedAt: string | null = null): AssistantPart => ({
  kind: 'text',
  text: value,
  sources: endedAt ? [BABBAGE] : [],
  startedAt: AT,
  endedAt,
});

const search = (
  status: 'running' | 'done' | 'failed',
  input: Record<string, unknown>,
): AssistantPart => ({
  kind: 'tool',
  id: 'srvtoolu_1',
  tool: TOOL_NAMES.webSearch,
  providerExecuted: true,
  input,
  status,
  result: status === 'done' ? RESULT : null,
  startedAt: AT,
  endedAt: status === 'running' ? null : LATER,
});

/** An answer as the registry tells it: thought, searched, written, titled, waited for, ended. */
const EVENTS: TurnEvent[] = [
  { type: 'part', index: 0, part: thinking('They ask') },
  { type: 'delta', index: 0, text: ' about Babbage.' },
  { type: 'part', index: 0, part: thinking('They ask about Babbage.', LATER) },
  { type: 'part', index: 1, part: search('running', {}) },
  { type: 'part', index: 1, part: search('running', { query: 'Babbage' }) },
  { type: 'part', index: 1, part: search('done', { query: 'Babbage' }) },
  { type: 'title', title: 'Analytical engines' },
  { type: 'waiting', wait: WAIT },
  { type: 'waited', waitId: WAIT.id },
  { type: 'part', index: 2, part: text('Babbage') },
  { type: 'delta', index: 2, text: ' designed it.' },
  { type: 'part', index: 2, part: text('Babbage designed it.', LATER) },
  { type: 'end', status: 'complete', error: null, promptTokens: 1200 },
];

function chunksOf(events: readonly TurnEvent[]): ArtemisUIMessageChunk[] {
  const writer = createUIChunkWriter('answer-1', METADATA);
  return [...writer.start(), ...events.flatMap((event) => writer.write(event))];
}

/** The message the AI SDK's own client makes of the chunks. */
async function messageOf(chunks: readonly ArtemisUIMessageChunk[]): Promise<ArtemisUIMessage> {
  const stream = new ReadableStream<ArtemisUIMessageChunk>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
  let last: ArtemisUIMessage | undefined;
  for await (const message of readUIMessageStream<ArtemisUIMessage>({ stream })) last = message;
  if (!last) throw new Error('No message.');
  return last;
}

describe('the UI chunk writer', () => {
  it('starts once, with the answer and its place', () => {
    const writer = createUIChunkWriter('answer-1', METADATA);
    expect(writer.start()).toEqual([
      { type: 'start', messageId: 'answer-1', messageMetadata: METADATA },
    ]);
    expect(writer.start()).toEqual([]);
    // Written before it started, an event starts it.
    const late = createUIChunkWriter('answer-2', METADATA);
    expect(late.write({ type: 'title', title: 'Hello' })[0]).toMatchObject({ type: 'start' });
  });

  it('tells only what is new of each part', () => {
    const chunks = chunksOf(EVENTS);
    const deltas = chunks.filter((chunk) => chunk.type.endsWith('-delta'));
    expect(deltas).toEqual([
      { type: 'reasoning-delta', id: 'answer-1-0', delta: 'They ask' },
      { type: 'reasoning-delta', id: 'answer-1-0', delta: ' about Babbage.' },
      { type: 'text-delta', id: 'answer-1-2', delta: 'Babbage' },
      { type: 'text-delta', id: 'answer-1-2', delta: ' designed it.' },
    ]);
    // A tool's input once it has one, its output once it came.
    expect(chunks.filter((chunk) => chunk.type.startsWith('tool-'))).toMatchObject([
      { type: 'tool-input-start', toolCallId: 'srvtoolu_1', toolName: TOOL_NAMES.webSearch },
      { type: 'tool-input-available', input: { query: 'Babbage' } },
      { type: 'tool-output-available', output: RESULT },
    ]);
    expect(chunks).toContainEqual({
      type: 'data-title',
      data: { title: 'Analytical engines' },
      transient: true,
    });
    expect(chunks.filter((chunk) => chunk.type === 'data-wait')).toEqual([
      { type: 'data-wait', id: WAIT.id, data: { wait: WAIT, open: true } },
      { type: 'data-wait', id: WAIT.id, data: { wait: WAIT, open: false } },
    ]);
    expect(chunks.at(-1)).toEqual({
      type: 'finish',
      messageMetadata: { ...METADATA, status: 'complete', error: null, promptTokens: 1200 },
    });
  });

  it("makes, through the AI SDK's own client, the message the conversation serves", async () => {
    const message = await messageOf(chunksOf(EVENTS));

    expect(message).toMatchObject({
      id: 'answer-1',
      role: 'assistant',
      metadata: { status: 'complete', promptTokens: 1200 },
      parts: [
        { type: 'reasoning', text: 'They ask about Babbage.', state: 'done' },
        {
          type: `tool-${TOOL_NAMES.webSearch}`,
          toolCallId: 'srvtoolu_1',
          state: 'output-available',
          input: { query: 'Babbage' },
          output: RESULT,
          providerExecuted: true,
        },
        { type: 'data-wait', id: WAIT.id, data: { wait: WAIT, open: false } },
        { type: 'text', text: 'Babbage designed it.', state: 'done' },
        { type: 'source-url', sourceId: BABBAGE.url, url: BABBAGE.url, title: BABBAGE.title },
      ],
    });
  });

  it('ends the parts left open when the answer stops', async () => {
    const chunks = chunksOf([
      { type: 'part', index: 0, part: text('Partial') },
      { type: 'end', status: 'stopped', error: null, promptTokens: null },
    ]);
    expect(chunks.slice(-2)).toEqual([
      { type: 'text-end', id: 'answer-1-0' },
      { type: 'finish', messageMetadata: { ...METADATA, status: 'stopped', promptTokens: null } },
    ]);
    expect((await messageOf(chunks)).parts).toMatchObject([
      { type: 'text', text: 'Partial', state: 'done' },
    ]);
  });

  it('tells a tool that ended without its result as failed', async () => {
    const chunks = chunksOf([
      { type: 'part', index: 0, part: search('running', { query: 'Babbage' }) },
      { type: 'part', index: 0, part: search('failed', { query: 'Babbage' }) },
    ]);
    expect(chunks.at(-1)).toMatchObject({
      type: 'tool-output-error',
      toolCallId: 'srvtoolu_1',
      errorText: expect.any(String),
    });
    expect((await messageOf(chunks)).parts).toMatchObject([{ state: 'output-error' }]);
  });
});
