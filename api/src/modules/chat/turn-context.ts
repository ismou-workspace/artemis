import {
  type Capabilities,
  MEMORY_PROFILE_LENGTH,
  MEMORY_PROFILE_PATH,
} from '@ismou-workspace/artemis-contracts';
import type { Attachment } from '../conversations/message-content';
import type { MemoryAtStart } from '../memory/memory.service';

/** A file as Melious is told of it. */
interface DescribedFile {
  name: string;
  contentType: string;
  size: number;
}

/** The project a conversation is in, as Melious is told it. */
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
  /** The person's memory as the conversation starts: its first message only, memory on. */
  remembered?: MemoryAtStart;
  /**
   * What the person's apps hold, the page the message comes from, and the entities attached
   * (`entity-context.ts`): blocks of their own, in this order.
   */
  blocks?: readonly string[];
}

/** The profile as a conversation starts with it, and the other files of memory. */
function memoryLines({ profile, paths }: MemoryAtStart): string[] {
  const lines =
    profile === undefined
      ? [`No memory profile yet: ${MEMORY_PROFILE_PATH} doesn't exist.`]
      : [
          `<memory_profile path="${MEMORY_PROFILE_PATH}">`,
          // It can't close its own block.
          profile.slice(0, MEMORY_PROFILE_LENGTH).replaceAll('</memory_profile', ''),
          '</memory_profile>',
          ...(profile.length > MEMORY_PROFILE_LENGTH
            ? [
                `The profile is cut: it is longer than ${MEMORY_PROFILE_LENGTH} characters. Shorten it to its essentials.`,
              ]
            : []),
        ];
  lines.push(
    paths.length > 0 ? `Other memory files: ${paths.join(', ')}` : 'No other memory files yet.',
  );
  return lines;
}

function sizeOf(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const describe = ({ name, contentType, size }: DescribedFile) =>
  `"${name}" (${contentType}, ${sizeOf(size)})`;

/**
 * What Melious is told along with a person's message, below it: when it is, what works, the
 * files attached, the project of the conversation, and, as it starts, the person's memory.
 */
export function turnContext({
  now,
  capabilities,
  memory,
  attachments,
  project,
  remembered,
  blocks = [],
}: TurnContextOptions): string {
  const lines = [
    '<turn_context>',
    `Now: ${DATE_FORMAT.format(now)} (UTC)`,
    `Pictures and products in visuals: ${capabilities.visuals ? 'available' : 'not set up'}`,
    `Memory: ${memory ? 'on' : 'off'}`,
  ];
  if (memory && remembered) lines.push(...memoryLines(remembered));
  if (attachments.length > 0) {
    lines.push(
      'Attached files (small UTF-8 text files and images are included in the message; other types are stored locally but unavailable to the model):',
    );
    for (const { attachment, file } of attachments) {
      const given = attachment.mode === 'file' ? ' (not readable by the model)' : '';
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
      lines.push(
        'Project files (supported text and image contents are included with the message):',
      );
      for (const file of project.files) lines.push(`- ${describe(file)}`);
    }
  }
  lines.push(...blocks, '</turn_context>');
  return lines.join('\n');
}
