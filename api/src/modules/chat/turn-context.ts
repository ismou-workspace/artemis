import type { Capabilities } from '@ismou-workspace/artemis-contracts';
import type { Attachment } from '../conversations/message-content';

/** A file as Claude is told of it. */
interface DescribedFile {
  name: string;
  contentType: string;
  size: number;
}

/** The project a conversation is in, as Claude is told it. */
export interface TurnProject {
  name: string;
  instructions: string;
  files: readonly DescribedFile[];
}

const DATE_FORMAT = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'full',
  timeStyle: 'short',
  timeZone: 'UTC',
});

export interface TurnContextOptions {
  now: Date;
  capabilities: Capabilities;
  /** Whether the person lets the assistant remember them. */
  memory: boolean;
  attachments: readonly { attachment: Attachment; file: DescribedFile }[];
  project?: TurnProject;
}

function sizeOf(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const describe = ({ name, contentType, size }: DescribedFile) =>
  `"${name}" (${contentType}, ${sizeOf(size)})`;

/**
 * What Claude is told along with a person's message, below it: when it is, what works, the
 * files attached, and the project of the conversation.
 */
export function turnContext({
  now,
  capabilities,
  memory,
  attachments,
  project,
}: TurnContextOptions): string {
  const lines = [
    '<turn_context>',
    `Now: ${DATE_FORMAT.format(now)} (UTC)`,
    `Pictures and products in visuals: ${capabilities.visuals ? 'available' : 'not set up'}`,
    `Memory: ${memory ? 'on' : 'off'}`,
  ];
  if (attachments.length > 0) {
    lines.push('Attached files, each in your code execution container too:');
    for (const { attachment, file } of attachments) {
      const given = attachment.mode === 'file' ? '' : ': given above';
      lines.push(`- ${describe(file)}${given}`);
    }
  }
  if (project) {
    lines.push(`Project of this conversation: "${project.name}"`);
    if (project.instructions) {
      // Its instructions can't close their own block.
      const instructions = project.instructions.replaceAll('</project_instructions', '');
      lines.push('<project_instructions>', instructions, '</project_instructions>');
    }
    if (project.files.length > 0) {
      lines.push('Project files, in your code execution container as they are now:');
      for (const file of project.files) lines.push(`- ${describe(file)}`);
    }
  }
  lines.push('</turn_context>');
  return lines.join('\n');
}
