import type { ImageBlockParam } from '@anthropic-ai/sdk/resources/messages';
import type { AttachmentMode } from '../conversations/message-content';
import type { ConversationFileRecord } from '../files/conversation-file.repository';

/** The largest picture sent to Melious. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** The largest text file sent to Melious. */
export const MAX_TEXT_BYTES = 200 * 1024;

const IMAGE_TYPES: readonly string[] = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

const TEXT_TYPES: readonly string[] = [
  'application/json',
  'application/xml',
  'application/javascript',
  'application/x-yaml',
  'application/yaml',
  'application/toml',
  'application/sql',
  'application/x-sh',
];

/** Extensions of text files, whatever type the browser gave them (`.ts` passes as a video). */
const TEXT_EXTENSIONS: readonly string[] = [
  'txt',
  'md',
  'markdown',
  'csv',
  'tsv',
  'json',
  'jsonl',
  'xml',
  'yaml',
  'yml',
  'toml',
  'ini',
  'log',
  'py',
  'js',
  'mjs',
  'cjs',
  'ts',
  'tsx',
  'jsx',
  'java',
  'kt',
  'c',
  'h',
  'cpp',
  'hpp',
  'cs',
  'go',
  'rs',
  'rb',
  'php',
  'swift',
  'sql',
  'sh',
  'bash',
  'html',
  'css',
  'scss',
  'vue',
  'svelte',
];

export function baseType(contentType: string): string {
  return contentType.split(';')[0]?.trim().toLowerCase() ?? '';
}

function isTextFile(file: Pick<ConversationFileRecord, 'name' | 'contentType'>): boolean {
  const type = baseType(file.contentType);
  const extension = file.name.includes('.') ? file.name.split('.').at(-1)?.toLowerCase() : '';
  return (
    type.startsWith('text/') ||
    TEXT_TYPES.includes(type) ||
    TEXT_EXTENSIONS.includes(extension ?? '')
  );
}

/**
 * How a supported file is represented in a message. Other binary files aren't sent: the model
 * opens their copy on the person's computer.
 */
export function attachmentModeOf(
  file: Pick<ConversationFileRecord, 'name' | 'contentType' | 'size'>,
): AttachmentMode {
  const type = baseType(file.contentType);
  if (IMAGE_TYPES.includes(type) && file.size <= MAX_IMAGE_BYTES) return 'image';
  if (isTextFile(file) && file.size <= MAX_TEXT_BYTES) return 'text';
  return 'file';
}

/** The file's text, when it is UTF-8. */
export function asText(content: Uint8Array): string | undefined {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(content);
  } catch {
    return undefined;
  }
}

/** A file of the conversation, read from Artemis's storage for a request to Melious. */
export interface LocalMessageFile {
  name: string;
  contentType: string;
  content: Uint8Array;
}

/** The picture of a file, when it is one within the size Melious is given. */
export function imageBlockOf(file: LocalMessageFile): ImageBlockParam | undefined {
  const type = baseType(file.contentType);
  if (!IMAGE_TYPES.includes(type) || file.content.byteLength > MAX_IMAGE_BYTES) return undefined;
  return {
    type: 'image',
    source: {
      type: 'base64',
      media_type: type as 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp',
      data: Buffer.from(file.content).toString('base64'),
    },
  };
}

/** The text of a file Melious can read: UTF-8 text within the size it is given. */
export function readableTextOf(file: LocalMessageFile): string | undefined {
  if (!isTextFile(file) || file.content.byteLength > MAX_TEXT_BYTES) return undefined;
  return asText(file.content);
}

/** Whether the model can be given the file itself: without a computer, only such files are taken. */
export function readableByModel(file: LocalMessageFile): boolean {
  return imageBlockOf(file) !== undefined || readableTextOf(file) !== undefined;
}
