import { WebUrlSchema } from '@ismou-workspace/contracts';
import { z } from 'zod';

/* Contract between the Artemis web client and its API. */

/** Route patterns of the Artemis API. */
export const ARTEMIS_API_PATHS = {
  /** GET → `Capabilities`: what Artemis can do, as its administrators set it up. */
  capabilities: '/api/capabilities',
  /**
   * GET → `ConversationSummary[]`, the account's conversations, latest first; POST `TurnInput`
   * (a first message) → `TurnStarted`: a new conversation, its answer being written.
   */
  conversations: '/api/conversations',
  /**
   * GET → `Conversation`, with the messages of the version shown; PATCH `ConversationUpdate` →
   * `ConversationSummary`; DELETE → 204, with its files, its sandbox and what memory kept of it.
   */
  conversation: '/api/conversations/:conversationId',
  /** POST `TurnInput` → `TurnStarted`: a message (new, or an edited one), or an answer again. */
  turns: '/api/conversations/:conversationId/turns',
  /**
   * GET → the answer being written, as server-sent `TurnEvent`s from its start (204 when none);
   * DELETE → 204: stops it, keeping what was written.
   */
  turn: '/api/conversations/:conversationId/turn',
  /** PUT `BranchSelection` → `Conversation`: shows another version of a message. */
  branch: '/api/conversations/:conversationId/branch',
  /** POST multipart (`file`) → `ConversationFile`: a file to attach to the next message. */
  files: '/api/files',
  /** GET → the file's content: an attachment, or a file the assistant shared. */
  fileContent: '/api/files/:fileId/content',
  /** GET → `Preferences`; PUT `PreferencesInput` → `Preferences`: the account's own. */
  preferences: '/api/preferences',
  /** GET `?q=&offset=` → `MemoryPage`; DELETE → 204: forgets everything about the account. */
  memories: '/api/memories',
  /** DELETE → 204: forgets one memory. */
  memory: '/api/memories/:memoryId',
  /** GET → `ServiceSetting[]`, for administrators of the platform's apps only. */
  services: '/api/settings/services',
  /** PUT `ServiceInput` → `ServiceSetting`; DELETE → 204: one outside service. */
  service: '/api/settings/services/:service',
  /** GET `?query=&count=` → `ImageResult[]`: pictures found on the web. */
  imageSearch: '/api/visuals/images',
  /** GET → a picture found on the web, served by Artemis (never fetched by the browser). */
  picture: '/api/visuals/pictures/:pictureId',
  /** GET `?name=&link=` → `ProductLookup`: a product's page and picture. */
  productLookup: '/api/visuals/products',
  /** GET → a site's small icon (`/favicon.ico`), served by Artemis: a source's badge shows it. */
  favicon: '/api/visuals/favicons/:host',
  /** GET → `Project[]`, the account's projects by name; POST `ProjectInput` → `Project`. */
  projects: '/api/projects',
  /**
   * PATCH `ProjectInput` → `Project`; DELETE → 204: the project and its files go, its
   * conversations stay, outside any project.
   */
  project: '/api/projects/:projectId',
  /**
   * GET → `ProjectFile[]`, by name; POST multipart (`file`) → `ProjectFile`, in place of the
   * project's file of the same name.
   */
  projectFiles: '/api/projects/:projectId/files',
  /** DELETE → 204: one file of the project. */
  projectFile: '/api/projects/:projectId/files/:fileId',
  /** GET → the content of one file of the project. */
  projectFileContent: '/api/projects/:projectId/files/:fileId/content',
} as const;

/**
 * How much Claude thinks before it answers: a level people choose, or `auto`, Artemis picking
 * one for each answer (TypeSafe's Jev decides when administrators set it; medium otherwise).
 */
export const EFFORTS = ['auto', 'low', 'medium', 'high'] as const;

export const EffortSchema = z.enum(EFFORTS);

export type Effort = z.infer<typeof EffortSchema>;

/** The levels an answer is written at: every effort but `auto`, which picks one of them. */
export const EFFORT_LEVELS = ['low', 'medium', 'high'] as const;

export const EffortLevelSchema = z.enum(EFFORT_LEVELS);

export type EffortLevel = z.infer<typeof EffortLevelSchema>;

export const DEFAULT_EFFORT: Effort = 'auto';

/** What Artemis can do, as administrators set it up: each outside service it reaches. */
export const CapabilitiesSchema = z.object({
  /** Claude (Anthropic) is set: Artemis answers. Nothing works without it. */
  assistant: z.boolean(),
  /** A Hindsight memory is set: Artemis remembers people across conversations. */
  memory: z.boolean(),
  /** An E2B sandbox is set: Artemis runs code and makes files. */
  sandbox: z.boolean(),
  /** Exa is set: Artemis searches and reads the web. */
  webSearch: z.boolean(),
  /** Brave Search is set: Artemis shows pictures and products. */
  visuals: z.boolean(),
});

export type Capabilities = z.infer<typeof CapabilitiesSchema>;

/** The largest file people attach to a message. */
export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;

/** The most files one message carries. */
export const MAX_ATTACHMENTS = 10;

export const FILE_ORIGINS = ['person', 'assistant'] as const;

/** A file of a conversation: attached by the person, or made and shared by the assistant. */
export const ConversationFileSchema = z.object({
  id: z.string(),
  name: z.string(),
  contentType: z.string(),
  size: z.number().int().nonnegative(),
  origin: z.enum(FILE_ORIGINS),
});

export type ConversationFile = z.infer<typeof ConversationFileSchema>;

/** A page the assistant read or found. */
export const SourceSchema = z.object({
  title: z.string().nullable(),
  url: z.string(),
});

export type Source = z.infer<typeof SourceSchema>;

/** What came of a tool the assistant ran, as people see it (the web client words it). */
export const ToolResultSchema = z.object({
  /** Its output, cut short when long (a command's, a file's text). */
  output: z.string().nullable(),
  /** How a command ended. */
  exitCode: z.number().int().nullable(),
  /** The pages it found or read. */
  sources: z.array(SourceSchema),
  /** The file it shared. */
  file: ConversationFileSchema.nullable(),
  /** Why it failed, as the tool reported it. */
  error: z.string().nullable(),
});

export type ToolResult = z.infer<typeof ToolResultSchema>;

export const TOOL_STATUSES = ['running', 'done', 'failed'] as const;

export type ToolStatus = (typeof TOOL_STATUSES)[number];

/** The tools the assistant runs, by name: all of them Artemis's own. */
export const TOOL_NAMES = {
  webSearch: 'web_search',
  webFetch: 'web_fetch',
  runCommand: 'run_command',
  readFile: 'read_file',
  writeFile: 'write_file',
  editFile: 'edit_file',
  shareFile: 'share_file',
  searchMemory: 'search_memory',
  askMemory: 'ask_memory',
  saveMemory: 'save_memory',
  saveToProject: 'save_to_project',
} as const;

/**
 * When a part was written: the time it began, and the time it ended (a tool's, when its result
 * came back); `null` while it goes on, or when it wasn't timed (what memory recalled).
 */
const PartTimingSchema = z.object({
  startedAt: z.iso.datetime().nullable(),
  endedAt: z.iso.datetime().nullable(),
});

/** One part of an answer, in the order it was written. */
export const AssistantPartSchema = z.discriminatedUnion('kind', [
  /** What memory recalled about the person before answering. */
  PartTimingSchema.extend({ kind: z.literal('memory'), memories: z.array(z.string()) }),
  /** A summary of the assistant's reasoning. */
  PartTimingSchema.extend({ kind: z.literal('thinking'), text: z.string() }),
  /** Text for the person, in Markdown. */
  PartTimingSchema.extend({ kind: z.literal('text'), text: z.string() }),
  /** A tool it ran, with what it was given and what came of it. */
  PartTimingSchema.extend({
    kind: z.literal('tool'),
    id: z.string(),
    tool: z.string(),
    input: z.record(z.string(), z.unknown()),
    status: z.enum(TOOL_STATUSES),
    result: ToolResultSchema.nullable(),
  }),
]);

export type AssistantPart = z.infer<typeof AssistantPartSchema>;

export const ANSWER_STATUSES = ['running', 'complete', 'stopped', 'failed'] as const;

export type AnswerStatus = (typeof ANSWER_STATUSES)[number];

const MessageBaseSchema = z.object({
  id: z.string(),
  /** The message it follows (`null` for the first). */
  parentId: z.string().nullable(),
  /** Every version of this message (its own id among them), oldest first. */
  versionIds: z.array(z.string()).min(1),
  createdAt: z.iso.datetime(),
});

export const MessageSchema = z.discriminatedUnion('author', [
  MessageBaseSchema.extend({
    author: z.literal('person'),
    text: z.string(),
    files: z.array(ConversationFileSchema),
  }),
  MessageBaseSchema.extend({
    author: z.literal('assistant'),
    /** The model that wrote it. */
    model: z.string(),
    /** The effort it was asked with. */
    effort: EffortSchema,
    /** The level it was written at (`auto` picked it); `null` until it was decided. */
    effortLevel: EffortLevelSchema.nullable(),
    status: z.enum(ANSWER_STATUSES),
    /** Why it failed, when it did. */
    error: z.string().nullable(),
    parts: z.array(AssistantPartSchema),
  }),
]);

export type Message = z.infer<typeof MessageSchema>;

export type PersonMessage = Extract<Message, { author: 'person' }>;

export type AssistantMessage = Extract<Message, { author: 'assistant' }>;

export const ConversationSummarySchema = z.object({
  id: z.string(),
  /** Named after its first message once answered; `null` until then. */
  title: z.string().nullable(),
  /** The project it belongs to, if any. */
  projectId: z.string().nullable(),
  updatedAt: z.iso.datetime(),
});

export type ConversationSummary = z.infer<typeof ConversationSummarySchema>;

export const ConversationSchema = ConversationSummarySchema.extend({
  /** The version shown, first message first. */
  messages: z.array(MessageSchema),
});

export type Conversation = z.infer<typeof ConversationSchema>;

/** A conversation renamed, or moved into a project (`null`: out of its project). */
export const ConversationUpdateSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    projectId: z.string().nullable().optional(),
  })
  .refine((update) => update.title !== undefined || update.projectId !== undefined, {
    message: 'Give a title, or a project.',
  });

export type ConversationUpdate = z.infer<typeof ConversationUpdateSchema>;

/** The longest message people send. */
export const MAX_MESSAGE_LENGTH = 100_000;

/**
 * Something for the assistant to answer: a message after `parentId` (a new one after the last
 * message, or a new version of one, after the message it followed), or a new version of an
 * answer.
 */
export const TurnInputSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('message'),
      parentId: z.string().nullable(),
      text: z.string().trim().max(MAX_MESSAGE_LENGTH),
      fileIds: z.array(z.string()).max(MAX_ATTACHMENTS).default([]),
      /** Left out, the conversation's latest effort (or the account's) goes on. */
      effort: EffortSchema.optional(),
      /** The project a new conversation starts in. */
      projectId: z.string().optional(),
    })
    .refine((input) => input.text !== '' || input.fileIds.length > 0, {
      message: 'Write something, or attach a file.',
      path: ['text'],
    }),
  z.object({
    kind: z.literal('retry'),
    /** The answer to write again. */
    messageId: z.string(),
    effort: EffortSchema.optional(),
  }),
]);

export type TurnInput = z.input<typeof TurnInputSchema>;

export const TurnStartedSchema = z.object({
  conversationId: z.string(),
  /** The answer being written. */
  messageId: z.string(),
});

export type TurnStarted = z.infer<typeof TurnStartedSchema>;

/** What happens to an answer as it is written, sent as server-sent events. */
export const TurnEventSchema = z.discriminatedUnion('type', [
  /** The part at `index` starts, or changes (a tool finished): it replaces what was there. */
  z.object({ type: z.literal('part'), index: z.number().int(), part: AssistantPartSchema }),
  /** More text for the text or thinking part at `index`. */
  z.object({ type: z.literal('delta'), index: z.number().int(), text: z.string() }),
  /** The conversation got its title. */
  z.object({ type: z.literal('title'), title: z.string() }),
  /** The answer ended: the conversation, read again, holds it whole. */
  z.object({
    type: z.literal('end'),
    status: z.enum(['complete', 'stopped', 'failed']),
    error: z.string().nullable(),
  }),
]);

export type TurnEvent = z.infer<typeof TurnEventSchema>;

/** The name of the server-sent events carrying `TurnEvent`s. */
export const TURN_EVENT_NAME = 'turn';

export const BranchSelectionSchema = z.object({
  /** The version to show: the conversation goes on from it, by its latest answers. */
  messageId: z.string(),
});

export type BranchSelection = z.infer<typeof BranchSelectionSchema>;

/** The longest instructions people give the assistant about themselves and how to answer. */
export const MAX_INSTRUCTIONS_LENGTH = 4000;

/** How one account likes Artemis. */
export const PreferencesSchema = z.object({
  /** What the assistant should know or do in every conversation. */
  instructions: z.string(),
  /** Whether the assistant remembers what the account tells it, across conversations. */
  memory: z.boolean(),
  /** The effort new conversations start with. */
  effort: EffortSchema,
});

export type Preferences = z.infer<typeof PreferencesSchema>;

export const PreferencesInputSchema = PreferencesSchema.extend({
  instructions: z.string().trim().max(MAX_INSTRUCTIONS_LENGTH),
});

export type PreferencesInput = z.input<typeof PreferencesInputSchema>;

/** How many memories a page lists. */
export const MEMORY_PAGE_SIZE = 50;

/** Something the assistant remembers about the account. */
export const MemorySchema = z.object({
  id: z.string(),
  text: z.string(),
  /** When it was said or happened, if known. */
  date: z.string().nullable(),
});

export type Memory = z.infer<typeof MemorySchema>;

export const MemoryPageSchema = z.object({
  memories: z.array(MemorySchema),
  total: z.number().int().nonnegative(),
});

export type MemoryPage = z.infer<typeof MemoryPageSchema>;

export const MemoryQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  offset: z.coerce.number().int().nonnegative().default(0),
});

/** The outside services Artemis reaches, each set by administrators. */
export const SERVICES = ['anthropic', 'hindsight', 'e2b', 'exa', 'brave', 'typesafe'] as const;

export const ServiceSchema = z.enum(SERVICES);

export type Service = z.infer<typeof ServiceSchema>;

/** What administrators give to reach a service. */
export interface ServiceFields {
  /**
   * Its address: `required` for a server of one's own (Hindsight), `optional` for a service
   * that may be self-hosted (E2B: its cloud when left out), `none` for a cloud service.
   */
  address: 'required' | 'optional' | 'none';
  /** A second address where its sandboxes are reached (a self-hosted E2B: its API's when left out). */
  sandboxAddress: boolean;
  /** Its key: `optional` for a server of one's own, which may ask for none. */
  key: 'required' | 'optional';
}

export const SERVICE_FIELDS: Readonly<Record<Service, ServiceFields>> = {
  anthropic: { address: 'none', sandboxAddress: false, key: 'required' },
  hindsight: { address: 'required', sandboxAddress: false, key: 'optional' },
  e2b: { address: 'optional', sandboxAddress: true, key: 'required' },
  exa: { address: 'none', sandboxAddress: false, key: 'required' },
  brave: { address: 'none', sandboxAddress: false, key: 'required' },
  typesafe: { address: 'none', sandboxAddress: false, key: 'required' },
};

/** The shortest key a service is given. */
export const MIN_SERVICE_KEY_LENGTH = 8;

/** One outside service, as administrators see it: its key never shows again, its end does. */
export const ServiceSettingSchema = z.object({
  service: ServiceSchema,
  configured: z.boolean(),
  /** Where it is reached (a Hindsight server, a self-hosted E2B), when it has an address. */
  url: z.string().nullable(),
  /** Where a self-hosted E2B's sandboxes are reached, when not at `url`. */
  sandboxUrl: z.string().nullable(),
  /** The last characters of its key, to recognize it. */
  keyHint: z.string().nullable(),
  updatedAt: z.iso.datetime().nullable(),
});

export type ServiceSetting = z.infer<typeof ServiceSettingSchema>;

/** A base URL: its path kept (a server behind a prefix), without trailing slash. */
const BaseUrlSchema = WebUrlSchema.transform((value) => {
  const url = new URL(value);
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
});

export const ServiceInputSchema = z.object({
  /** Its address, for a service that has one (`SERVICE_FIELDS`); `null` forgets an optional one. */
  url: BaseUrlSchema.nullable().optional(),
  /** Where its sandboxes are reached (a self-hosted E2B); `null` forgets it. */
  sandboxUrl: BaseUrlSchema.nullable().optional(),
  /** The key. Left out, the saved one stays (Hindsight may have none). */
  key: z.string().trim().min(MIN_SERVICE_KEY_LENGTH).max(500).optional(),
});

export type ServiceInput = z.input<typeof ServiceInputSchema>;

/** The most pictures one image search gives. */
export const MAX_IMAGE_RESULTS = 8;

export const ImageSearchQuerySchema = z.object({
  query: z.string().trim().min(1).max(200),
  count: z.coerce.number().int().min(1).max(MAX_IMAGE_RESULTS).default(4),
});

/** A picture found on the web: served by Artemis (`picture`), credited to its page. */
export const ImageResultSchema = z.object({
  title: z.string(),
  /** The page it comes from. */
  pageUrl: z.string(),
  pictureId: z.string(),
  thumbnailId: z.string(),
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
});

export type ImageResult = z.infer<typeof ImageResultSchema>;

export const ProductLookupQuerySchema = z.object({
  name: z.string().trim().min(1).max(200),
  /** The product's page, when the assistant knew it. */
  link: WebUrlSchema.optional(),
});

/** A product's page and picture, as found on the web. */
export const ProductLookupSchema = z.object({
  link: z.string().nullable(),
  pictureId: z.string().nullable(),
});

export type ProductLookup = z.infer<typeof ProductLookupSchema>;
