import type { Capabilities } from '@ismou-workspace/artemis-contracts';
import type { Attachment } from '../conversations/message-content';
import type { ConversationFileRecord } from '../files/conversation-file.repository';

const DATE_FORMAT = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'full',
  timeStyle: 'short',
  timeZone: 'UTC',
});

export interface TurnContextOptions {
  now: Date;
  capabilities: Capabilities;
  /** Whether memory is on for the person (set up, and wanted). */
  memory: boolean;
  memories: readonly string[];
  attachments: readonly { attachment: Attachment; file: ConversationFileRecord }[];
}

function sizeOf(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function whereIs({ attachment }: TurnContextOptions['attachments'][number]): string {
  switch (attachment.mode) {
    case 'image':
    case 'document':
    case 'text':
      return attachment.sandboxPath
        ? `given above, and in the sandbox at ${attachment.sandboxPath}`
        : 'given above';
    case 'sandbox':
      return `in the sandbox at ${attachment.sandboxPath}`;
    default:
      return 'you cannot open it (the sandbox is not set up)';
  }
}

const availability = (available: boolean) => (available ? 'available' : 'not set up');

/**
 * What Claude is told along with a person's message, below it: when it is, what works, the
 * files attached, and what memory recalled.
 */
export function turnContext({
  now,
  capabilities,
  memory,
  memories,
  attachments,
}: TurnContextOptions): string {
  const lines = [
    '<turn_context>',
    `Now: ${DATE_FORMAT.format(now)} (UTC)`,
    `Web search and reading: ${availability(capabilities.webSearch)}`,
    `Sandbox: ${availability(capabilities.sandbox)}`,
    `Pictures and products in visuals: ${availability(capabilities.visuals)}`,
    `Memory: ${memory ? 'on' : 'off'}`,
  ];
  if (attachments.length > 0) {
    lines.push('Attached files:');
    for (const entry of attachments) {
      const { name, contentType, size } = entry.file;
      lines.push(`- "${name}" (${contentType}, ${sizeOf(size)}): ${whereIs(entry)}`);
    }
  }
  if (memories.length > 0) {
    lines.push('What you remember about the person:');
    for (const remembered of memories) lines.push(`- ${remembered}`);
  }
  lines.push('</turn_context>');
  return lines.join('\n');
}
