import { posix } from 'node:path';
import type { ContentBlock } from '@anthropic-ai/sdk/resources/messages';
import { sandboxLinkPath, TOOL_NAMES } from '@ismou-workspace/artemis-contracts';
import type { Logger } from '@ismou-workspace/server-kit';
import type { SharedFile } from '../conversations/message-content';
import type { ConversationFileService } from '../files/conversation-file.service';
import type { Sandbox } from '../sandbox/sandbox.service';

/** A Markdown link or image to a file of the sandbox: `(sandbox:/…)` or `(<sandbox:/…>)`. */
const SANDBOX_LINK = /\]\(\s*(?:<(sandbox:[^>\n]+)>|(sandbox:(?:\([^()\s]*\)|[^()\s])+))/g;

/** The types of the files shown or commonly downloaded, by extension. */
const CONTENT_TYPES: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  pdf: 'application/pdf',
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  html: 'text/html',
  json: 'application/json',
  zip: 'application/zip',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  mp4: 'video/mp4',
};

/** The files of the sandbox a step's text links to (its own, and the messages it sent). */
export function sharedPathsOf(blocks: readonly ContentBlock[]): string[] {
  const texts = blocks.flatMap((block) => {
    if (block.type === 'text') return [block.text];
    if (block.type !== 'tool_use' || block.name !== TOOL_NAMES.sendMessage) return [];
    const { text } = block.input as { text?: unknown };
    return typeof text === 'string' ? [`\n${text}`] : [];
  });
  const paths = [...texts.join('').matchAll(SANDBOX_LINK)].flatMap(
    (match) => sandboxLinkPath(match[1] ?? match[2] ?? '') ?? [],
  );
  return [...new Set(paths)];
}

export interface ShareOptions {
  files: Pick<ConversationFileService, 'keep' | 'freeName'>;
  sandbox: Sandbox;
  accountId: string;
  conversationId: string;
  logger: Logger;
}

/**
 * Keeps a copy of each file an answer links to with the conversation, so the person has it as it
 * was then, whatever happens to the sandbox. One that can't be read is shared as missing.
 */
export async function shareFiles(
  paths: readonly string[],
  signal: AbortSignal,
  { files, sandbox, accountId, conversationId, logger }: ShareOptions,
): Promise<SharedFile[]> {
  const shared: SharedFile[] = [];
  for (const path of paths) {
    try {
      const name = posix.basename(path);
      const content = await sandbox.read(path, signal);
      const extension = posix.extname(name).slice(1).toLowerCase();
      const file = await files.keep({
        accountId,
        conversationId,
        name: files.freeName(conversationId, name),
        contentType: CONTENT_TYPES[extension] ?? 'application/octet-stream',
        content,
      });
      shared.push({ path, file });
    } catch (error) {
      if (signal.aborted) throw error;
      logger.warn({ err: error, conversationId, path }, 'A file could not be shared.');
      shared.push({ path, file: null });
    }
  }
  return shared;
}
