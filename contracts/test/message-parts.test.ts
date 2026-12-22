import { describe, expect, it } from 'vitest';
import {
  confirmationsOf,
  filesOf,
  openWaitsOf,
  segmentsOf,
  sourcesOf,
  textOf,
  toolStatusOf,
} from '../src/client/message-parts.ts';
import type {
  ArtemisUIMessagePart,
  ConversationFile,
  ToolPart,
  ToolResult,
  Wait,
} from '../src/index.ts';

const BABBAGE = 'https://example.org/babbage';

const PLAN: ConversationFile = {
  id: 'file-1',
  name: 'plan.csv',
  contentType: 'text/csv',
  size: 12,
  origin: 'assistant',
};

const result = (overrides: Partial<ToolResult> = {}): ToolResult => ({
  output: null,
  exitCode: null,
  sources: [],
  files: [],
  error: null,
  ...overrides,
});

const thought: ArtemisUIMessagePart = { type: 'reasoning', text: 'Which engine?' };

const searched: ToolPart = {
  type: 'tool-web_search',
  toolCallId: 'srvtoolu_1',
  state: 'output-available',
  input: { query: 'Babbage' },
  output: result({ sources: [{ url: BABBAGE, title: 'Charles Babbage' }] }),
};

const ran: ToolPart = {
  type: 'tool-bash',
  toolCallId: 'srvtoolu_2',
  state: 'output-available',
  input: { command: 'make plan.csv' },
  output: result({ files: [PLAN] }),
};

const confirmation: Wait = {
  kind: 'confirmation',
  id: 'wait-1',
  toolUseId: 'toolu_1',
  expiresAt: '2026-12-07T12:10:00.000Z',
  change: {
    operation: 'delete',
    type: 'calendar.event',
    typeNames: { en: 'Event' },
    title: 'Dentist',
    providerName: 'Calendar',
    fields: [],
  },
};

describe('an answer’s parts, as the chat shows them', () => {
  it('folds the steps between texts, each text citing its pages inline', () => {
    const parts: ArtemisUIMessagePart[] = [
      thought,
      searched,
      { type: 'text', text: 'Babbage designed it.\n' },
      { type: 'source-url', sourceId: BABBAGE, url: BABBAGE, title: 'Charles Babbage' },
      { type: 'text', text: ' Lovelace wrote for it.' },
      ran,
    ];

    expect(segmentsOf(parts)).toEqual([
      { kind: 'activity', start: 0, parts: [thought, searched] },
      {
        kind: 'text',
        start: 2,
        text: `Babbage designed it. [source](<${BABBAGE}>)\n Lovelace wrote for it.`,
      },
      { kind: 'activity', start: 5, parts: [ran] },
    ]);
    expect(textOf(parts)).toBe('Babbage designed it.\n\n\n Lovelace wrote for it.');
  });

  it('keeps a text’s sources when a message is queued between them', () => {
    const parts: ArtemisUIMessagePart[] = [
      { type: 'text', text: 'Babbage designed it.' },
      { type: 'data-queued', data: { id: 'q', text: 'And?', fileIds: [], entities: [], at: '' } },
      { type: 'source-url', sourceId: BABBAGE, url: BABBAGE, title: 'Charles Babbage' },
    ];
    expect(segmentsOf(parts)).toEqual([
      { kind: 'text', start: 0, text: `Babbage designed it. [source](<${BABBAGE}>)` },
    ]);
  });

  it('shows what the person sent meanwhile as a segment of its own, between the texts', () => {
    const steer = {
      id: 'steer-1',
      text: 'Also the date?',
      fileIds: [],
      entities: [],
      at: '2026-12-16T10:00:00.000Z',
    };
    const parts: ArtemisUIMessagePart[] = [
      { type: 'text', text: 'Before.' },
      { type: 'data-steer', data: steer },
      { type: 'text', text: 'After.' },
    ];
    expect(segmentsOf(parts)).toEqual([
      { kind: 'text', start: 0, text: 'Before.' },
      { kind: 'steer', start: 1, data: steer },
      { kind: 'text', start: 2, text: 'After.' },
    ]);
  });

  it('gathers the pages found or cited, and the files made', () => {
    const parts: ArtemisUIMessagePart[] = [
      searched,
      { type: 'text', text: 'See there.' },
      { type: 'source-url', sourceId: 'other', url: 'https://example.org/other' },
      ran,
    ];

    expect([...sourcesOf(parts).entries()]).toEqual([
      [BABBAGE, { url: BABBAGE, title: 'Charles Babbage' }],
      ['https://example.org/other', { url: 'https://example.org/other', title: null }],
    ]);
    expect([...filesOf(parts).values()]).toEqual([PLAN]);
  });

  it('tells what it still waits for, and how each tool went', () => {
    const waiting: ToolPart = {
      type: 'tool-delete_entity',
      toolCallId: 'toolu_1',
      state: 'input-available',
      input: {},
    };
    const parts: ArtemisUIMessagePart[] = [
      waiting,
      { type: 'data-wait', id: 'wait-1', data: { wait: confirmation, open: true } },
    ];
    const ended: ArtemisUIMessagePart[] = [
      waiting,
      { type: 'data-wait', id: 'wait-1', data: { wait: confirmation, open: false } },
    ];

    expect(confirmationsOf(parts)).toEqual([confirmation]);
    expect(openWaitsOf(ended)).toEqual([]);
    expect(toolStatusOf(waiting)).toBe('running');
    expect(toolStatusOf(searched)).toBe('done');
    expect(toolStatusOf({ ...ran, output: result({ error: 'Too many requests.' }) })).toBe(
      'failed',
    );
    expect(
      toolStatusOf({
        type: 'tool-web_search',
        toolCallId: 'srvtoolu_3',
        state: 'output-error',
        input: {},
        errorText: 'The answer ended before this tool gave its result.',
      }),
    ).toBe('failed');
  });
});
