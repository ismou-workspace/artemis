import type { ContentBlock, ToolResultBlockParam } from '@anthropic-ai/sdk/resources/messages';
import type { ToolResult } from '@ismou-workspace/artemis-contracts';

/**
 * How Claude is given an attached file besides its copy in its code execution container,
 * decided once when the message is sent: Claude is given every earlier message again, exactly
 * as before, with each new one.
 */
export const ATTACHMENT_MODES = [
  /** A picture Claude looks at. */
  'image',
  /** A PDF Claude reads, pages and pictures included. */
  'document',
  /** Text Claude reads (source code, notes, data). */
  'text',
  /** Only in the container: Claude opens it with code. */
  'file',
] as const;

export type AttachmentMode = (typeof ATTACHMENT_MODES)[number];

export interface Attachment {
  /** `conversation_files.id`. */
  fileId: string;
  /** Its name, as Claude is given it. */
  name: string;
  mode: AttachmentMode;
  /** Its copy in Claude's Files API, once given to Claude (as the answer starts). */
  claudeFileId: string | null;
}

/** A file of the conversation's project, given to Claude's container with a message. */
export interface GivenProjectFile {
  name: string;
  claudeFileId: string;
}

/** A person's message, as stored. */
export interface PersonContent {
  text: string;
  attachments: Attachment[];
  /**
   * The project's files given to Claude's container with this message: those new, or changed,
   * since the earlier messages.
   */
  projectFiles: GivenProjectFile[];
  /** What Claude was told along with the message (the date, its files, its project), word for word. */
  context: string;
}

/** When a block was written, in milliseconds since the epoch; a tool call ends with its result. */
export interface BlockTime {
  startedAt: number;
  endedAt: number | null;
}

/** One request to Claude while answering, and what its tools gave. */
export interface AnswerStep {
  /** What Claude wrote, as it returned it (reasoning, text, its tools' calls and results). */
  blocks: ContentBlock[];
  /** What Claude was given back for each of Artemis's tools it called, in order. */
  results: ToolResultBlockParam[];
  /** What each tool gave, as people see it, by the id of its call (Claude's tools and Artemis's). */
  outputs: Record<string, ToolResult>;
  /** When each block was written, by its index in `blocks`. */
  times: (BlockTime | null)[];
}

/** An answer, as stored: every request it took, so Claude is given it again as it was. */
export interface AnswerContent {
  steps: AnswerStep[];
  /** How long the prompt of its latest request was, in tokens (fresh and cached alike). */
  promptTokens?: number;
}
