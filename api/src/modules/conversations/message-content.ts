import type { ContentBlock, ToolResultBlockParam } from '@anthropic-ai/sdk/resources/messages';
import type { ToolResult } from '@ismou-workspace/artemis-contracts';

/**
 * How Claude is given an attached file, decided once when the message is sent: Claude is given
 * every earlier message again, exactly as before, with each new one.
 */
export const ATTACHMENT_MODES = [
  /** A picture Claude looks at. */
  'image',
  /** A PDF Claude reads, pages and pictures included. */
  'document',
  /** Text Claude reads (source code, notes, data). */
  'text',
  /** Only named: Claude opens it in its sandbox. */
  'sandbox',
  /** Only named: Claude can't open it. */
  'unreadable',
] as const;

export type AttachmentMode = (typeof ATTACHMENT_MODES)[number];

export interface Attachment {
  /** `conversation_files.id`. */
  fileId: string;
  mode: AttachmentMode;
  /** Where it lies in the conversation's sandbox, when there was one to give Claude. */
  sandboxPath: string | null;
}

/** A person's message, as stored. */
export interface PersonContent {
  text: string;
  attachments: Attachment[];
  /** What memory recalled about the person before the answer, shown with it. */
  memories: string[];
  /**
   * What Claude was told along with the message (the date, the tools it could use, what memory
   * recalled), word for word.
   */
  context: string;
}

/** One request to Claude while answering, and what its tools gave. */
/** When a block was written, in milliseconds since the epoch; a tool call ends with its result. */
export interface BlockTime {
  startedAt: number;
  endedAt: number | null;
}

export interface AnswerStep {
  /** What Claude wrote, as it returned it (reasoning, text, the tools it called). */
  blocks: ContentBlock[];
  /** What Claude was given back for each tool it called, in order. */
  results: ToolResultBlockParam[];
  /** What each tool gave, as people see it, by the id Claude gave its call. */
  outputs: Record<string, ToolResult>;
  /** When each block was written, by its index in `blocks`. */
  times: (BlockTime | null)[];
}

/** An answer, as stored: every request it took, so Claude is given it again as it was. */
export interface AnswerContent {
  steps: AnswerStep[];
}
