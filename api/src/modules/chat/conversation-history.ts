import type { ContentBlockParam, MessageParam } from '@anthropic-ai/sdk/resources/messages';
import type { MessageRecord } from '../conversations/message.repository';
import type { AnswerStep, AttachmentMode, PersonContent } from '../conversations/message-content';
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
 * How a supported file is represented in a Melious message. PDFs and other binary files are
 * retained locally but aren't sent because Melious doesn't document file/container uploads.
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

export interface LocalMessageFile {
  name: string;
  contentType: string;
  content: Uint8Array;
}

function fileBlock(file: LocalMessageFile): ContentBlockParam | undefined {
  const type = baseType(file.contentType);
  if (IMAGE_TYPES.includes(type) && file.content.byteLength <= MAX_IMAGE_BYTES) {
    return {
      type: 'image',
      source: {
        type: 'base64',
        media_type: type as 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp',
        data: Buffer.from(file.content).toString('base64'),
      },
    };
  }
  const text = isTextFile(file) ? asText(file.content) : undefined;
  if (text !== undefined && file.content.byteLength <= MAX_TEXT_BYTES) {
    return { type: 'text', text: JSON.stringify({ attached_file: file.name, content: text }) };
  }
  return undefined;
}

/** A person's message and supported local files, as Melious receives them. */
function personBlocks(
  content: PersonContent,
  files: ReadonlyMap<string, LocalMessageFile>,
): ContentBlockParam[] {
  const blocks: ContentBlockParam[] = [];
  for (const attachment of content.attachments) {
    const file = files.get(attachment.fileId);
    const block = file && fileBlock(file);
    if (block) blocks.push(block);
  }
  for (const file of content.projectFiles) {
    const local = files.get(file.projectFileId);
    const block = local && fileBlock(local);
    if (block) blocks.push(block);
  }
  if (content.text) blocks.push({ type: 'text', text: content.text });
  blocks.push({ type: 'text', text: content.context });
  return blocks;
}

/**
 * An answer written, as Melious is given it again: a call of one of Melious's own tools that never
 * got its result (the answer stopped while Melious's tools ran, after a pause) is left out.
 */
function settled(steps: readonly AnswerStep[]): AnswerStep[] {
  const answered = new Set(
    steps.flatMap((step) =>
      step.blocks.flatMap((block) => ('tool_use_id' in block ? [block.tool_use_id] : [])),
    ),
  );
  return steps.map((step) => ({
    ...step,
    blocks: step.blocks.filter(
      (block) => block.type !== 'server_tool_use' || answered.has(block.id),
    ),
  }));
}

/**
 * The conversation down to the message being answered, then what the answer wrote so far, as
 * Melious is given it: exactly as every time before. Each answer is every request it took, with
 * what Artemis's tools gave back; the one being written goes on as it stands.
 */
export function historyFor(
  path: readonly MessageRecord[],
  steps: readonly AnswerStep[] = [],
  files: ReadonlyMap<string, LocalMessageFile> = new Map(),
): MessageParam[] {
  const history: { role: 'user' | 'assistant'; content: ContentBlockParam[] }[] = [];
  const append = (role: 'user' | 'assistant', blocks: readonly ContentBlockParam[]) => {
    const last = history.at(-1);
    // Turns of the same author follow each other when an answer stopped before writing
    // anything, ended on its tools' results, or went on after a pause: they make one turn.
    if (last?.role === role) last.content.push(...blocks);
    else history.push({ role, content: [...blocks] });
  };
  const appendSteps = (answer: readonly AnswerStep[]) => {
    for (const step of answer) {
      append('assistant', step.blocks);
      const fileBlocks = (step.fileIds ?? []).flatMap((fileId) => {
        const file = files.get(fileId);
        const block = file && fileBlock(file);
        return block ? [block] : [];
      });
      if (step.results.length > 0) append('user', [...step.results, ...fileBlocks]);
    }
  };
  for (const message of path) {
    if (message.author === 'person') append('user', personBlocks(message.content, files));
    else appendSteps(settled(message.content.steps));
  }
  appendSteps(steps);
  return history;
}
