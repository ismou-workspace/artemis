import type { ContentBlockParam, MessageParam } from '@anthropic-ai/sdk/resources/messages';
import type { MessageRecord } from '../conversations/message.repository';
import type { AnswerStep, AttachmentMode, PersonContent } from '../conversations/message-content';
import type { ConversationFileRecord } from '../files/conversation-file.repository';

/** The largest picture Claude looks at. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** The largest PDF Claude reads. */
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

/** The largest text file Claude reads whole. */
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
 * How Claude is given a file besides its container: looked at, read, or only there, opened with
 * code. A text file must also be UTF-8: `asText` tells, and it is only in the container otherwise.
 */
export function attachmentModeOf(
  file: Pick<ConversationFileRecord, 'name' | 'contentType' | 'size'>,
): AttachmentMode {
  const type = baseType(file.contentType);
  if (IMAGE_TYPES.includes(type) && file.size <= MAX_IMAGE_BYTES) return 'image';
  if (type === 'application/pdf' && file.size <= MAX_DOCUMENT_BYTES) return 'document';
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

/**
 * A person's message as Claude is given it: the files it looks at or reads, every file in its
 * container (its attachments, its project's new files), their text, then its context.
 */
function personBlocks(content: PersonContent): ContentBlockParam[] {
  const blocks: ContentBlockParam[] = [];
  for (const { mode, name, claudeFileId: file_id } of content.attachments) {
    if (!file_id) continue;
    if (mode === 'image') blocks.push({ type: 'image', source: { type: 'file', file_id } });
    else if (mode === 'document' || mode === 'text') {
      blocks.push({ type: 'document', title: name, source: { type: 'file', file_id } });
    }
  }
  const uploads = [...content.attachments, ...content.projectFiles].flatMap(({ claudeFileId }) =>
    claudeFileId ? [{ type: 'container_upload' as const, file_id: claudeFileId }] : [],
  );
  blocks.push(...uploads);
  if (content.text) blocks.push({ type: 'text', text: content.text });
  blocks.push({ type: 'text', text: content.context });
  return blocks;
}

/**
 * An answer written, as Claude is given it again: a call of one of Claude's own tools that never
 * got its result (the answer stopped while Claude's tools ran, after a pause) is left out.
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
 * Claude is given it: exactly as every time before (Claude checks its earlier reasoning against
 * it). Each answer is every request it took, with what Artemis's tools gave back; the one being
 * written goes on as it stands (after a pause, Claude takes up its own tools' calls).
 */
export function historyFor(
  path: readonly MessageRecord[],
  steps: readonly AnswerStep[] = [],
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
      // The files its tools read go into Claude's container, after their results.
      const uploads = (step.uploads ?? []).map((file_id) => ({
        type: 'container_upload' as const,
        file_id,
      }));
      if (step.results.length > 0) append('user', [...step.results, ...uploads]);
    }
  };
  for (const message of path) {
    if (message.author === 'person') append('user', personBlocks(message.content));
    else appendSteps(settled(message.content.steps));
  }
  appendSteps(steps);
  return history;
}
