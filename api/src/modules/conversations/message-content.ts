import type { ContentBlock, ToolResultBlockParam } from '@anthropic-ai/sdk/resources/messages';
import type {
  ConversationFile,
  EffortChoice,
  MessageEntity,
  Preparation,
  ToolResult,
} from '@ismou-workspace/artemis-contracts';

/**
 * How the model is given an attached file, besides its copy on the person's computer. Decided once
 * when the message is sent: every earlier message is given again, exactly as before.
 */
const ATTACHMENT_MODES = [
  /** A picture it looks at. */
  'image',
  /** A PDF it reads, pages and pictures included. */
  'document',
  /** Text it reads (source code, notes, data). */
  'text',
  /** Not in the message: opened on the computer, when there is one. */
  'file',
] as const;

export type AttachmentMode = (typeof ATTACHMENT_MODES)[number];

export interface Attachment {
  /** `conversation_files.id`. */
  fileId: string;
  /** Its name, as Melious is given it. */
  name: string;
  mode: AttachmentMode;
  /** The content of an attached entity (a drive's document): the conversation shows the entity. */
  fromEntity?: boolean;
  /** For such a file: the id of the entity it comes from (`EntitySnapshot.id`). */
  entityId?: string;
}

/**
 * An entity attached to a message, as it was when the message was sent: Melious is given its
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
interface MessagePage {
  pageId: string;
  actions: string[];
}

/**
 * The blocks of the system context as a message left them: the revision each block is at, and
 * what tells when it changes. A block is sent again only when it changed; one that didn't keeps
 * its entry from the message before.
 */
export interface SentContext {
  /** Whether there was a computer then: gaining or losing one sends the skills again. */
  computer?: boolean;
  /** The entity types' block, as its children were rendered. */
  entityTypes?: SentBlock;
  /** The files of memory as last named to the model, by name, in their order. */
  memory?: Record<string, SentMemoryFile>;
  /** The list of the skills. */
  skills?: SentBlock;
}

/**
 * A file of memory as a message left it: `stamp` tells when it changed, and `element` (a file
 * given whole, as written) is stored only by a message that sent it.
 */
export interface SentMemoryFile {
  revision: number;
  stamp: string;
  element?: string;
}

/**
 * A block of the system context as a message left it: `fingerprint` tells when it changed, and
 * `block` (the element as written) is stored only by a message that sent it.
 */
export interface SentBlock {
  revision: number;
  fingerprint: string;
  block?: string;
}

/** A person's message, as stored. */
export interface PersonContent {
  text: string;
  attachments: Attachment[];
  /** The system context Melious was given with the message, word for word (`<system_context_…>`). */
  context: string;
  /** Which blocks of the system context the message sent, and at which revision. */
  sent?: SentContext;
  /** The entities attached (none before Artemis took any). */
  entities?: EntitySnapshot[];
  /** The page it was written from, in the assistant's dock (what it showed is in `context`). */
  page?: MessagePage;
}

/** When a block was written, in milliseconds since the epoch; a tool call ends with its result. */
export interface BlockTime {
  startedAt: number;
  endedAt: number | null;
  /** A call of Artemis's tools: when the model was done writing it, before it ran. */
  writtenAt?: number;
  /** How long it then waited behind the other calls before it ran. */
  queuedMs?: number;
}

/**
 * What the person sent while the answer was being written (a steer): it joins the answer after the
 * step it was sent in, and Melious is given it with that step's results, as a message of the
 * person's. `at` is when it was sent.
 */
export interface Steer {
  /** Its client's name for it; none for those sent before they had one. */
  id?: string;
  text: string;
  /** Its files, which Melious is given as the other attachments of the conversation are. */
  fileIds: string[];
  /** The entities it attaches, as they were when it was sent. */
  entities: EntitySnapshot[];
  at: string;
}

/** One request to Melious while answering, and what its tools gave. */
export interface AnswerStep {
  /** What Melious wrote, as it returned it (reasoning, text, its tools' calls and results). */
  blocks: ContentBlock[];
  /** What Melious was given back for each of Artemis's tools it called, in order. */
  results: ToolResultBlockParam[];
  /** What each tool gave, as people see it, by the id of its call (Melious's tools and Artemis's). */
  outputs: Record<string, ToolResult>;
  /** When each block was written, by its index in `blocks`. */
  times: (BlockTime | null)[];
  /** Local files added to the next model request when their type is supported. */
  fileIds?: string[];
  /**
   * What the person sent after this step's results, while the answer went on: given to Melious
   * with those results. A step with no blocks of its own only carries steers (see `Steer`).
   */
  steers?: Steer[];
  /** The files of the person's computer its text links to, as they were kept then. */
  shared?: SharedFile[];
}

/** A file of the sandbox an answer links to (`sandbox:`), and its copy; `null` when unreadable. */
export interface SharedFile {
  path: string;
  file: ConversationFile | null;
}

/** An answer, as stored: every request it took, so Melious is given it again as it was. */
export interface AnswerContent {
  steps: AnswerStep[];
  /** How long the prompt of its latest request was, in tokens (fresh and cached alike). */
  promptTokens?: number;
  /** What was read before the first request, when the message's context was still to write. */
  preparation?: Preparation;
  /** The reasoning effort the decision model chose, when it was asked. */
  effortChoice?: EffortChoice;
}
