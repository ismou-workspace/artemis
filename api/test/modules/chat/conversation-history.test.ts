import type { ContentBlock } from '@anthropic-ai/sdk/resources/messages';
import { describe, expect, it } from 'vitest';
import {
  asText,
  attachmentModeOf,
  historyFor,
  MAX_IMAGE_BYTES,
  MAX_TEXT_BYTES,
} from '../../../src/modules/chat/conversation-history';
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
  content: { text: '', attachments: [], projectFiles: [], context: 'Now: today.', ...content },
});

const answer = (steps: AnswerStep[]): AnswerRecord => ({
  id: 'answer',
  conversationId: 'conversation',
  parentId: 'person',
  createdAt: new Date(0),
  visitedAt: null,
  author: 'assistant',
  model: 'claude-haiku-5-5',
  effort: 'medium',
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

describe('attachments, as Claude is given them', () => {
  it('are looked at, read, or only in the container', () => {
    expect(attachmentModeOf(file('photo.jpg', 'image/jpeg'))).toBe('image');
    expect(attachmentModeOf(file('report.pdf', 'application/pdf'))).toBe('document');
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

describe('the history Claude is given', () => {
  it("gives a person's files, those of the project in the container, the text and the context", () => {
    const message = person({
      text: 'Compare them.',
      attachments: [
        { fileId: 'a', name: 'photo.png', mode: 'image', claudeFileId: 'file_photo' },
        { fileId: 'b', name: 'notes.md', mode: 'text', claudeFileId: 'file_notes' },
        { fileId: 'c', name: 'sheet.xlsx', mode: 'file', claudeFileId: 'file_sheet' },
      ],
      projectFiles: [{ name: 'brief.pdf', claudeFileId: 'file_brief' }],
    });

    expect(historyFor([message])).toEqual([
      {
        role: 'user',
        content: [
          { type: 'image', source: { type: 'file', file_id: 'file_photo' } },
          { type: 'document', title: 'notes.md', source: { type: 'file', file_id: 'file_notes' } },
          { type: 'container_upload', file_id: 'file_photo' },
          { type: 'container_upload', file_id: 'file_notes' },
          { type: 'container_upload', file_id: 'file_sheet' },
          { type: 'container_upload', file_id: 'file_brief' },
          { type: 'text', text: 'Compare them.' },
          { type: 'text', text: 'Now: today.' },
        ],
      },
    ]);
  });

  it("leaves out of past answers the calls of Claude's tools that got no result", () => {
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
    expect(history[0]?.content).toContainEqual({ type: 'text', text: 'Again' });
  });
});
