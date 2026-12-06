import { describe, expect, it } from 'vitest';
import {
  asText,
  attachmentModeOf,
  MAX_IMAGE_BYTES,
  MAX_TEXT_BYTES,
  sandboxPathFor,
} from '../../../src/modules/chat/conversation-history';
import { SANDBOX_UPLOADS_FOLDER } from '../../../src/modules/sandbox/e2b-sandbox.client';

const file = (name: string, contentType: string, size = 100) => ({ name, contentType, size });

describe('attachments, as Claude is given them', () => {
  it('are looked at, read, or opened in the sandbox', () => {
    expect(attachmentModeOf(file('photo.jpg', 'image/jpeg'), false)).toBe('image');
    expect(attachmentModeOf(file('report.pdf', 'application/pdf'), false)).toBe('document');
    expect(attachmentModeOf(file('notes.md', 'text/markdown; charset=utf-8'), false)).toBe('text');
    expect(attachmentModeOf(file('data.json', 'application/json'), false)).toBe('text');
    // Browsers type TypeScript as a video: its extension says it's text.
    expect(attachmentModeOf(file('main.ts', 'video/mp2t'), false)).toBe('text');
    expect(attachmentModeOf(file('sheet.xlsx', 'application/vnd.ms-excel'), true)).toBe('sandbox');
    expect(attachmentModeOf(file('sheet.xlsx', 'application/vnd.ms-excel'), false)).toBe(
      'unreadable',
    );
  });

  it('go to the sandbox when too large to be given', () => {
    expect(attachmentModeOf(file('photo.png', 'image/png', MAX_IMAGE_BYTES + 1), true)).toBe(
      'sandbox',
    );
    expect(attachmentModeOf(file('log.txt', 'text/plain', MAX_TEXT_BYTES + 1), true)).toBe(
      'sandbox',
    );
  });

  it('are read as text when UTF-8 only', () => {
    expect(asText(new TextEncoder().encode('été'))).toBe('été');
    expect(asText(new Uint8Array([0xff, 0xfe, 0x00]))).toBeUndefined();
  });

  it('keep their name in the sandbox, numbered when taken', () => {
    const taken = new Set([
      `${SANDBOX_UPLOADS_FOLDER}/data.csv`,
      `${SANDBOX_UPLOADS_FOLDER}/data (2).csv`,
    ]);
    expect(sandboxPathFor('data.csv', taken)).toBe(`${SANDBOX_UPLOADS_FOLDER}/data (3).csv`);
    expect(sandboxPathFor('README', new Set())).toBe(`${SANDBOX_UPLOADS_FOLDER}/README`);
    expect(sandboxPathFor('..', new Set())).toBe(`${SANDBOX_UPLOADS_FOLDER}/file`);
  });
});
