import type { ContentBlock, ToolResultBlockParam } from '@anthropic-ai/sdk/resources/messages';
import type { MessageEntity, ToolResult } from '@ismou-workspace/artemis-contracts';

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
  /** The content of an attached entity (a drive's document): the conversation shows the entity. */
  fromEntity?: boolean;
}

/**
 * An entity attached to a message, as it was when the message was sent: Claude is given its
 * data (cut past a size) and, for a file, its content as an attachment.
 */
export interface EntitySnapshot extends MessageEntity {
  /** Its data as JSON, cut past `MAX_SNAPSHOT_LENGTH` characters. */
  data: string;
  /** Its data was cut. */
  cut: boolean;
  /** Why a file's content isn't given (too large): its data alone is. */
  fileNote: string | null;
}

/** The page a message was written from: the actions offered then, run by that page only. */
export interface MessagePage {
  pageId: string;
  actions: string[];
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
  /** The entities attached (none before Artemis took any). */
  entities?: EntitySnapshot[];
  /** The page it was written from, in the assistant's dock (what it showed is in `context`). */
  page?: MessagePage;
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
  /** Files of Claude's Files API copied into its container with the results (files it read). */
  uploads?: string[];
}

/** An answer, as stored: every request it took, so Claude is given it again as it was. */
export interface AnswerContent {
  steps: AnswerStep[];
  /** How long the prompt of its latest request was, in tokens (fresh and cached alike). */
  promptTokens?: number;
}
