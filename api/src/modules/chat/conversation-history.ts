import type { ContentBlockParam, MessageParam } from '@anthropic-ai/sdk/resources/messages';
import type { MessageRecord } from '../conversations/message.repository';
import type { AttachmentMode, PersonContent } from '../conversations/message-content';
import type { ConversationFileRecord } from '../files/conversation-file.repository';
import { SANDBOX_UPLOADS_FOLDER } from '../sandbox/e2b-sandbox.client';

/** The largest picture Claude looks at. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** The largest PDF Claude reads. */
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

/** The largest text file Claude reads whole. */
export const MAX_TEXT_BYTES = 200 * 1024;

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'] as const;

type ImageType = (typeof IMAGE_TYPES)[number];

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

function baseType(contentType: string): string {
  return contentType.split(';')[0]?.trim().toLowerCase() ?? '';
}

function isImageType(type: string): type is ImageType {
  return (IMAGE_TYPES as readonly string[]).includes(type);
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
 * How Claude can be given a file: looked at, read, or only named (opened in the sandbox when
 * there is one). A text file must also be UTF-8: `asText` falls back on the sandbox otherwise.
 */
export function attachmentModeOf(
  file: Pick<ConversationFileRecord, 'name' | 'contentType' | 'size'>,
  sandboxAvailable: boolean,
): AttachmentMode {
  const type = baseType(file.contentType);
  if (isImageType(type) && file.size <= MAX_IMAGE_BYTES) return 'image';
  if (type === 'application/pdf' && file.size <= MAX_DOCUMENT_BYTES) return 'document';
  if (isTextFile(file) && file.size <= MAX_TEXT_BYTES) return 'text';
  return sandboxAvailable ? 'sandbox' : 'unreadable';
}

/** The file's text, when it is UTF-8. */
export function asText(content: Uint8Array): string | undefined {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(content);
  } catch {
    return undefined;
  }
}

/** Where a file goes in the sandbox: its name, numbered when taken ("data (2).csv"). */
export function sandboxPathFor(name: string, taken: ReadonlySet<string>): string {
  const safe = name === '.' || name === '..' ? 'file' : name;
  const dot = safe.lastIndexOf('.');
  const [stem, extension] = dot > 0 ? [safe.slice(0, dot), safe.slice(dot)] : [safe, ''];
  let path = `${SANDBOX_UPLOADS_FOLDER}/${safe}`;
  for (let number = 2; taken.has(path); number++) {
    path = `${SANDBOX_UPLOADS_FOLDER}/${stem} (${number})${extension}`;
  }
  return path;
}

/** A file of a message, with its content when Claude is given it. */
export interface LoadedAttachment {
  file: ConversationFileRecord;
  content: Uint8Array | undefined;
}

function base64(content: Uint8Array): string {
  return Buffer.from(content).toString('base64');
}

/** A person's message as Claude is given it: their files, their text, then its context. */
function personBlocks(
  content: PersonContent,
  attachments: ReadonlyMap<string, LoadedAttachment>,
): ContentBlockParam[] {
  const blocks: ContentBlockParam[] = [];
  for (const attachment of content.attachments) {
    const loaded = attachments.get(attachment.fileId);
    if (!loaded?.content) continue;
    const { file, content: bytes } = loaded;
    const type = baseType(file.contentType);
    if (attachment.mode === 'image' && isImageType(type)) {
      blocks.push({
        type: 'image',
        source: { type: 'base64', media_type: type, data: base64(bytes) },
      });
    } else if (attachment.mode === 'document') {
      blocks.push({
        type: 'document',
        title: file.name,
        source: { type: 'base64', media_type: 'application/pdf', data: base64(bytes) },
      });
    } else if (attachment.mode === 'text') {
      blocks.push({
        type: 'document',
        title: file.name,
        source: { type: 'text', media_type: 'text/plain', data: asText(bytes) ?? '' },
      });
    }
  }
  if (content.text) blocks.push({ type: 'text', text: content.text });
  blocks.push({ type: 'text', text: content.context });
  return blocks;
}

/** The files of `path` Claude is given the content of (looked at or read), by id. */
export function givenFileIds(path: readonly MessageRecord[]): string[] {
  return path.flatMap((message) =>
    message.author === 'person'
      ? message.content.attachments
          .filter((attachment) => ['image', 'document', 'text'].includes(attachment.mode))
          .map((attachment) => attachment.fileId)
      : [],
  );
}

/**
 * The conversation down to the message being answered, as Claude is given it: exactly as
 * every time before (Claude checks its earlier reasoning against it). Each answer is every
 * request it took, with what its tools gave back.
 */
export function historyFor(
  path: readonly MessageRecord[],
  attachments: ReadonlyMap<string, LoadedAttachment>,
): MessageParam[] {
  const history: { role: 'user' | 'assistant'; content: ContentBlockParam[] }[] = [];
  const append = (role: 'user' | 'assistant', blocks: readonly ContentBlockParam[]) => {
    const last = history.at(-1);
    // Turns of the same author follow each other when an answer stopped before writing
    // anything, or ended on its tools' results: they make one turn.
    if (last?.role === role) last.content.push(...blocks);
    else history.push({ role, content: [...blocks] });
  };
  for (const message of path) {
    if (message.author === 'person') {
      append('user', personBlocks(message.content, attachments));
      continue;
    }
    for (const step of message.content.steps) {
      append('assistant', step.blocks);
      if (step.results.length > 0) append('user', step.results);
    }
  }
  return history;
}
