import type { ContentBlock } from '@anthropic-ai/sdk/resources/messages';
import { describe, expect, it } from 'vitest';
import { historyFor } from '../../../src/modules/chat/conversation-history';
import {
  asText,
  attachmentModeOf,
  MAX_IMAGE_BYTES,
  MAX_TEXT_BYTES,
} from '../../../src/modules/chat/file-content';
import type {
  AnswerRecord,
  PersonMessageRecord,
} from '../../../src/modules/conversations/message.repository';
import type { AnswerStep } from '../../../src/modules/conversations/message-content';

const file = (name: string, contentType: string, size = 100) => ({ name, contentType, size });

const person = (content: Partial<PersonMessageRecord['content']>): PersonMessageRecord => ({
  id: 'person',
  conversationId: 'conversation',
  parentId: null,
  createdAt: new Date(0),
  visitedAt: null,
  author: 'person',
  content: { text: '', attachments: [], context: 'Now: today.', ...content },
});

const answer = (steps: AnswerStep[]): AnswerRecord => ({
  id: 'answer',
  conversationId: 'conversation',
  parentId: 'person',
  createdAt: new Date(0),
  visitedAt: null,
  author: 'assistant',
  model: 'glm-5.3-flash',
  status: 'complete',
  error: null,
  content: { steps },
});

const step = (blocks: unknown[]): AnswerStep => ({
  blocks: blocks as ContentBlock[],
  results: [],
  outputs: {},
  times: [],
});

const search = { type: 'server_tool_use', id: 'srvtoolu_1', name: 'web_search', input: {} };
const found = { type: 'web_search_tool_result', tool_use_id: 'srvtoolu_1', content: [] };

describe('attachments sent to Melious', () => {
  it('classifies supported content and leaves unsupported files local', () => {
    expect(attachmentModeOf(file('photo.jpg', 'image/jpeg'))).toBe('image');
    expect(attachmentModeOf(file('report.pdf', 'application/pdf'))).toBe('file');
    expect(attachmentModeOf(file('notes.md', 'text/markdown; charset=utf-8'))).toBe('text');
    expect(attachmentModeOf(file('data.json', 'application/json'))).toBe('text');
    // Browsers type TypeScript as a video: its extension says it's text.
    expect(attachmentModeOf(file('main.ts', 'video/mp2t'))).toBe('text');
    expect(attachmentModeOf(file('sheet.xlsx', 'application/vnd.ms-excel'))).toBe('file');
  });

  it('are only in the container when too large to be given', () => {
    expect(attachmentModeOf(file('photo.png', 'image/png', MAX_IMAGE_BYTES + 1))).toBe('file');
    expect(attachmentModeOf(file('log.txt', 'text/plain', MAX_TEXT_BYTES + 1))).toBe('file');
  });

  it('are read as text when UTF-8 only', () => {
    expect(asText(new TextEncoder().encode('été'))).toBe('été');
    expect(asText(new Uint8Array([0xff, 0xfe, 0x00]))).toBeUndefined();
  });
});

describe('the history sent to Melious', () => {
  it('sends supported attachment content and excludes unsupported files', () => {
    const message = person({
      text: 'Compare them.',
      attachments: [
        { fileId: 'a', name: 'photo.png', mode: 'image' },
        { fileId: 'b', name: 'notes.md', mode: 'text' },
        { fileId: 'c', name: 'sheet.xlsx', mode: 'file' },
      ],
    });

    expect(
      historyFor(
        [message],
        [],
        new Map([
          ['a', { name: 'photo.png', contentType: 'image/png', content: new Uint8Array([1, 2]) }],
          [
            'b',
            {
              name: 'notes.md',
              contentType: 'text/markdown',
              content: new TextEncoder().encode('Notes'),
            },
          ],
          [
            'c',
            {
              name: 'sheet.xlsx',
              contentType: 'application/vnd.ms-excel',
              content: new Uint8Array([3]),
            },
          ],
        ]),
      ),
    ).toEqual([
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Now: today.' },
          {
            type: 'text',
            text: '<user_message>\n<attachment type="file" name="photo.png" mime="image/png" size="2 B"/>',
          },
          {
            type: 'image',
            source: { type: 'base64', media_type: 'image/png', data: 'AQI=' },
          },
          {
            type: 'text',
            text: [
              '<attachment type="file" name="notes.md" mime="text/markdown" size="5 B">',
              'Notes',
              '</attachment>',
              '<attachment type="file" name="sheet.xlsx" mime="application/vnd.ms-excel" size="1 B" readable="no"/>',
              '<content>',
              'Compare them.',
              '</content>',
              '</user_message>',
            ].join('\n'),
          },
        ],
      },
    ]);
  });

  it("leaves out of past answers the calls of Melious's tools that got no result", () => {
    const stopped = answer([step([{ type: 'text', text: 'Searching.', citations: null }, search])]);
    const searched = answer([
      step([search, found, { type: 'text', text: 'Found.', citations: null }]),
    ]);

    expect(historyFor([person({ text: 'Hi' }), stopped])[1]?.content).toEqual([
      { type: 'text', text: 'Searching.', citations: null },
    ]);
    expect(historyFor([person({ text: 'Hi' }), searched])[1]?.content).toHaveLength(3);
  });

  it('goes on with the answer being written as it stands, after a pause', () => {
    const paused = step([search]);
    const history = historyFor([person({ text: 'Hi' })], [paused]);

    expect(history.at(-1)).toEqual({ role: 'assistant', content: [search] });
  });

  it('makes one turn of messages of the same author', () => {
    const empty = answer([]);
    const history = historyFor([person({ text: 'Hi' }), empty, person({ text: 'Again' })]);

    expect(history).toHaveLength(1);
    expect(history[0]?.content).toContainEqual(
      expect.objectContaining({ text: expect.stringContaining('<content>\nAgain\n</content>') }),
    );
  });
});

describe('the tool results of past answers', () => {
  it('clears the results of an answer older than its last two requests, as the one written gets them', () => {
    const result = (id: string) => ({
      type: 'tool_result' as const,
      tool_use_id: id,
      content: 'x'.repeat(500),
    });
    const step = (id: string) => ({
      blocks: [{ type: 'tool_use', id, name: 'web_fetch', input: {} } as unknown as ContentBlock],
      results: [result(id)],
      outputs: {},
      times: [],
    });
    const past = answer([step('a'), step('b'), step('c')]);
    const history = historyFor([person({ text: 'hi' }), past]);
    const serialized = JSON.stringify(history);
    expect(serialized).toContain('[cleared:');
    // The two newest requests keep their results in full.
    expect(serialized.match(/x{500}/g)?.length).toBe(2);
  });
});
