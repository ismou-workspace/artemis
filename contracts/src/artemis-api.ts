import {
  AssistantHostSchema,
  AssistantValueSchema,
  EntityPointerSchema,
  EntityRefSchema,
  PageActionNameSchema,
  PageContextSchema,
  WebUrlSchema,
} from '@ismou-workspace/contracts';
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
   * `ConversationSummary`; DELETE → 204, with its files.
   */
  conversation: '/api/conversations/:conversationId',
  /** POST `TurnInput` → `TurnStarted`: a message (new, or an edited one), or an answer again. */
  turns: '/api/conversations/:conversationId/turns',
  /**
   * GET → the answer being written, as server-sent `TurnEvent`s from its start (204 when none);
   * DELETE → 204: stops it, keeping what was written.
   */
  turn: '/api/conversations/:conversationId/turn',
  /**
   * POST `WaitAnswer` → 204: answers what the answer being written waits for (a change to
   * confirm, a page action's result); 404 when it waits for no such thing, 409 once answered.
   */
  turnWait: '/api/conversations/:conversationId/turn/waits/:waitId',
  /** PUT `BranchSelection` → `Conversation`: shows another version of a message. */
  branch: '/api/conversations/:conversationId/branch',
  /**
   * POST → 204: a page still shows this temporary conversation, which stays an hour more
   * (`TEMPORARY_CONVERSATION_TTL_MS`).
   */
  keepAlive: '/api/conversations/:conversationId/keep-alive',
  /** POST multipart (`file`) → `ConversationFile`: a file to attach to the next message. */
  files: '/api/files',
  /** GET → the file's content: an attachment, or a file the assistant made. */
  fileContent: '/api/files/:fileId/content',
  /**
   * POST multipart (`audio`, a recording; `locale`, the language of the page) → `Transcription`:
   * what the person dictated, as text.
   */
  transcriptions: '/api/transcriptions',
  /** GET → `Preferences`; PUT `PreferencesInput` → `Preferences`: the account's own. */
  preferences: '/api/preferences',
  /** GET → `MemoryFile[]`, by path; DELETE → 204: forgets everything about the account. */
  memoryFiles: '/api/memory-files',
  /**
   * GET → `MemoryFileContent`; PUT `MemoryFileInput` → `MemoryFile`; DELETE → 204: one file of
   * the assistant's memory.
   */
  memoryFile: '/api/memory-files/:fileId',
  /**
   * GET → `Skill[]`, the account's skills by name; POST multipart (`file`: a `.zip` of the skill's
   * folder, or its `SKILL.md` alone) → `Skill`, in place of the account's skill of the same name.
   */
  skills: '/api/skills',
  /** PATCH `SkillUpdate` → `Skill`; DELETE → 204: one skill of the account. */
  skill: '/api/skills/:skillId',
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
  /**
   * GET `SearchQuery` (`?q=&kind=`) → `SearchResults`: the account's conversations (by title)
   * and messages matching the query, temporary conversations left out; with none, the latest
   * conversations.
   */
  search: '/api/search',
} as const;

/** How much Claude thinks before it answers, from the quickest to the most thorough. */
export const EFFORTS = ['low', 'medium', 'high', 'max'] as const;

export const EffortSchema = z.enum(EFFORTS);

export type Effort = z.infer<typeof EffortSchema>;

export const DEFAULT_EFFORT: Effort = 'medium';

/** What Artemis can do, as administrators set it up: each outside service it reaches. */
export const CapabilitiesSchema = z.object({
  /**
   * Claude (Anthropic) is set: Artemis answers, searches and reads the web, runs code, makes
   * files and remembers. Nothing works without it.
   */
  assistant: z.boolean(),
  /** Brave Search is set: Artemis shows pictures and products. */
  visuals: z.boolean(),
  /**
   * Groq or OpenAI is set: people dictate their messages (Groq's Whisper Large v3, or else
   * OpenAI's GPT-Transcribe).
   */
  dictation: z.boolean(),
  /** OpenAI is set: Artemis draws and edits pictures (GPT Image). */
  imageGeneration: z.boolean(),
});

export type Capabilities = z.infer<typeof CapabilitiesSchema>;

/** The most entities one message carries. */
export const MAX_MESSAGE_ENTITIES = 10;

/** An entity attached to a message: read when it is sent, Claude given it as it was then. */
export const AttachedEntitySchema = EntityRefSchema.extend({
  /** The share it is reached through (`null`: the person's own). */
  via: EntityPointerSchema.nullable().default(null),
});

export type AttachedEntity = z.input<typeof AttachedEntitySchema>;

/** An entity attached to a message, as the conversation shows it. */
export const MessageEntitySchema = EntityRefSchema.extend({
  via: EntityPointerSchema.nullable(),
  title: z.string(),
  /** The app keeping it. */
  providerName: z.string(),
  /** Its content came as a file (a document of a drive), given to Claude like an attachment. */
  file: z.boolean(),
});

export type MessageEntity = z.infer<typeof MessageEntitySchema>;

/**
 * The page a message is written from, in the assistant's dock: which app's page, what it shows
 * and what it does (`PageContext`). `pageId` names the embed's load: page actions run there only.
 */
export const TurnPageSchema = z.object({
  pageId: z.string().min(8).max(100),
  host: AssistantHostSchema,
  context: PageContextSchema,
});

export type TurnPage = z.infer<typeof TurnPageSchema>;

/** The largest file people attach to a message. */
export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;

/** The most files one message carries. */
export const MAX_ATTACHMENTS = 10;

export const FILE_ORIGINS = ['person', 'assistant'] as const;

/** A file of a conversation: attached by the person, or made by the assistant. */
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
  /** The files it made, kept with the conversation. */
  files: z.array(ConversationFileSchema),
  /** Why it failed, as the tool reported it. */
  error: z.string().nullable(),
});

export type ToolResult = z.infer<typeof ToolResultSchema>;

/** `waiting`: the tool waits for the person (a change to confirm) or the page (an action). */
export const TOOL_STATUSES = ['running', 'waiting', 'done', 'failed'] as const;

export type ToolStatus = (typeof TOOL_STATUSES)[number];

/**
 * The tools the assistant runs, by name: Claude's own, run by Anthropic (the web, code
 * execution), and Artemis's (memory, projects).
 */
export const TOOL_NAMES = {
  webSearch: 'web_search',
  webFetch: 'web_fetch',
  /** Code Claude runs on what it found on the web, to keep what matters. */
  codeExecution: 'code_execution',
  /** A shell command in Claude's code execution container. */
  bash: 'bash_code_execution',
  /** A file of Claude's code execution container, viewed, created or edited. */
  textEditor: 'text_editor_code_execution',
  memory: 'memory',
  saveToProject: 'save_to_project',
  /** A picture drawn, or edited, by OpenAI's GPT Image. */
  generateImage: 'generate_image',
  /** The person's entities of a type, through the core (`search` narrows them). */
  findEntities: 'find_entities',
  readEntity: 'read_entity',
  /** What an entity that is a file holds, given to Claude or copied into its container. */
  readEntityFile: 'read_entity_file',
  /** A type's data schema, operations, and what the person allowed. */
  describeEntityType: 'describe_entity_type',
  /** Changes to entities: each confirmed by the person first. */
  createEntity: 'create_entity',
  updateEntity: 'update_entity',
  deleteEntity: 'delete_entity',
  /** An action of the page the person writes from (the assistant's dock): run by that page. */
  pageAction: 'page_action',
} as const;

/**
 * When a part was written: the time it began, and the time it ended (a tool's, when its result
 * came back); `null` while it goes on.
 */
const PartTimingSchema = z.object({
  startedAt: z.iso.datetime().nullable(),
  endedAt: z.iso.datetime().nullable(),
});

/** How long a change waits for the person to confirm it: unconfirmed, it is refused. */
export const CONFIRMATION_TIMEOUT_MS = 10 * 60 * 1000;

/** How long a page action waits for its page: past it, the page is taken as gone. */
export const PAGE_ACTION_TIMEOUT_MS = 30 * 1000;

export const ENTITY_CHANGE_OPERATIONS = ['create', 'update', 'delete'] as const;

export type EntityChangeOperation = (typeof ENTITY_CHANGE_OPERATIONS)[number];

/** A field of an entity's data a change sets: its value before (none for a create), and after. */
export const ChangedFieldSchema = z.object({
  name: z.string(),
  before: z.json().optional(),
  after: z.json().optional(),
});

export type ChangedField = z.infer<typeof ChangedFieldSchema>;

/** A change to an entity, as the person confirms it. */
export const EntityChangeSchema = z.object({
  operation: z.enum(ENTITY_CHANGE_OPERATIONS),
  type: z.string(),
  /** The type's name, by locale (`en` always): "Event", "Événement". */
  typeNames: z.record(z.string(), z.string()),
  /** The entity's title: its current one, or the new one's. */
  title: z.string(),
  /** The app keeping it. */
  providerName: z.string(),
  /** What changes: every field of a new entity; those an update changes; none for a delete. */
  fields: z.array(ChangedFieldSchema),
});

export type EntityChange = z.infer<typeof EntityChangeSchema>;

const WaitBaseSchema = z.object({
  id: z.string(),
  /** The tool call waiting. */
  toolUseId: z.string(),
  /** Unanswered by then, it ends: a change is refused, a page taken as gone. */
  expiresAt: z.iso.datetime(),
});

/** What an answer being written waits for: the person to confirm a change, or a page to act. */
export const WaitSchema = z.discriminatedUnion('kind', [
  WaitBaseSchema.extend({ kind: z.literal('confirmation'), change: EntityChangeSchema }),
  WaitBaseSchema.extend({
    kind: z.literal('page-action'),
    /** The page (an embed's load) that sent the message: it alone runs the action. */
    pageId: z.string(),
    action: PageActionNameSchema,
    input: AssistantValueSchema,
  }),
]);

export type Wait = z.infer<typeof WaitSchema>;

/** The person's answer to a change: allowed, refused, or every change of this answer allowed. */
export const CONFIRMATION_DECISIONS = ['allow', 'deny', 'allow-all'] as const;

export type ConfirmationDecision = (typeof CONFIRMATION_DECISIONS)[number];

/** How a page action went, as the page answered it. */
export const PageActionResultSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), output: AssistantValueSchema }),
  z.object({ ok: z.literal(false), error: z.string().max(500) }),
]);

export type PageActionResult = z.infer<typeof PageActionResultSchema>;

/** An answer to a wait (`turnWait`). */
export const WaitAnswerSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('confirmation'), decision: z.enum(CONFIRMATION_DECISIONS) }),
  z.object({
    kind: z.literal('page-action'),
    pageId: z.string().min(1).max(100),
    result: PageActionResultSchema,
  }),
]);

export type WaitAnswer = z.infer<typeof WaitAnswerSchema>;

/** One part of an answer, in the order it was written. */
export const AssistantPartSchema = z.discriminatedUnion('kind', [
  /** A summary of the assistant's reasoning. */
  PartTimingSchema.extend({ kind: z.literal('thinking'), text: z.string() }),
  /**
   * Text for the person, in Markdown, with the pages it cites. One answer's text may run over
   * several of these parts (a sentence citing a page is a part of its own): they read as one.
   */
  PartTimingSchema.extend({
    kind: z.literal('text'),
    text: z.string(),
    sources: z.array(SourceSchema),
  }),
  /** A tool it ran, with what it was given and what came of it. */
  PartTimingSchema.extend({
    kind: z.literal('tool'),
    id: z.string(),
    tool: z.string(),
    input: z.record(z.string(), z.unknown()),
    status: z.enum(TOOL_STATUSES),
    result: ToolResultSchema.nullable(),
    /** What it waits for, while `waiting`. */
    wait: WaitSchema.optional(),
  }),
]);

export type AssistantPart = z.infer<typeof AssistantPartSchema>;

/**
 * The prompt beyond which an answer costs more: Haiku 5.5 bills a request over 100,000 tokens
 * five times as much. A conversation that long tells people, discreetly.
 */
export const LONG_PROMPT_TOKENS = 100_000;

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
    /** The entities attached with it, as they were then. */
    entities: z.array(MessageEntitySchema),
  }),
  MessageBaseSchema.extend({
    author: z.literal('assistant'),
    /** The model that wrote it. */
    model: z.string(),
    /** How much it thought. */
    effort: EffortSchema,
    status: z.enum(ANSWER_STATUSES),
    /** Why it failed, when it did. */
    error: z.string().nullable(),
    /** How long its prompt was, in tokens, at its last request: none before Claude answered. */
    promptTokens: z.number().int().nonnegative().nullable(),
    parts: z.array(AssistantPartSchema),
  }),
]);

export type Message = z.infer<typeof MessageSchema>;

export type PersonMessage = Extract<Message, { author: 'person' }>;

export type AssistantMessage = Extract<Message, { author: 'assistant' }>;

/**
 * A temporary conversation: kept out of the conversations listed and of the assistant's memory,
 * deleted once no page showed it for an hour. `personalized`, the assistant knows the person
 * (their name, instructions, memory, skills) without remembering anything new; `unpersonalized`,
 * it knows nothing of them.
 */
export const TEMPORARY_MODES = ['personalized', 'unpersonalized'] as const;

export const TemporaryModeSchema = z.enum(TEMPORARY_MODES);

export type TemporaryMode = z.infer<typeof TemporaryModeSchema>;

/** How long a temporary conversation stays once no page shows it. */
export const TEMPORARY_CONVERSATION_TTL_MS = 60 * 60 * 1000;

/** How often a page showing a temporary conversation keeps it (`keepAlive`). */
export const KEEP_ALIVE_INTERVAL_MS = 5 * 60 * 1000;

export const ConversationSummarySchema = z.object({
  id: z.string(),
  /** Named after its first message once answered; `null` until then. */
  title: z.string().nullable(),
  /** The project it belongs to, if any. */
  projectId: z.string().nullable(),
  /** How it is temporary; `null` for a conversation kept. */
  temporary: TemporaryModeSchema.nullable(),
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
      entities: z.array(AttachedEntitySchema).max(MAX_MESSAGE_ENTITIES).default([]),
      /** Written in the assistant's dock: the page it is written from. */
      page: TurnPageSchema.optional(),
      /** Left out, the conversation's latest effort (or the account's) goes on. */
      effort: EffortSchema.optional(),
      /** The project a new conversation starts in. */
      projectId: z.string().optional(),
      /** A new conversation that is temporary, and how (never in a project). */
      temporary: TemporaryModeSchema.optional(),
    })
    .refine((input) => input.text !== '' || input.fileIds.length > 0 || input.entities.length > 0, {
      message: 'Write something, or attach a file.',
      path: ['text'],
    })
    .refine((input) => input.entities.length === 0 || input.temporary !== 'unpersonalized', {
      message: 'A temporary chat that knows nothing of you takes no entities.',
      path: ['entities'],
    })
    .refine((input) => !(input.temporary && input.projectId), {
      message: 'A temporary conversation is in no project.',
      path: ['temporary'],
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
  /** The answer waits for the person or a page (`turnWait` answers it). */
  z.object({ type: z.literal('waiting'), wait: WaitSchema }),
  /** A wait ended: answered, expired, or the answer stopped. */
  z.object({ type: z.literal('waited'), waitId: z.string() }),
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

/** The longest file of the assistant's memory, in characters. */
export const MAX_MEMORY_FILE_LENGTH = 100_000;

/**
 * The file of memory that says who the person is and how they like answers: Claude is given it
 * as each conversation starts (its first `MEMORY_PROFILE_LENGTH` characters), the others when
 * it reads them.
 */
export const MEMORY_PROFILE_PATH = '/memories/profile.md';

/** How much of the profile a conversation starts with, in characters. */
export const MEMORY_PROFILE_LENGTH = 2_000;

/**
 * A file of the assistant's memory of an account: Claude writes there what it learns of the
 * person (`/memories` and below); its profile is given as each conversation starts, the others
 * read when they help.
 */
export const MemoryFileSchema = z.object({
  id: z.string(),
  /** Where Claude keeps it: `/memories/preferences.md`. */
  path: z.string(),
  /** In characters. */
  size: z.number().int().nonnegative(),
  updatedAt: z.iso.datetime(),
});

export type MemoryFile = z.infer<typeof MemoryFileSchema>;

export const MemoryFileContentSchema = MemoryFileSchema.extend({ content: z.string() });

export type MemoryFileContent = z.infer<typeof MemoryFileContentSchema>;

/** A file of memory, rewritten by its owner. */
export const MemoryFileInputSchema = z.object({
  content: z.string().max(MAX_MEMORY_FILE_LENGTH),
});

export type MemoryFileInput = z.infer<typeof MemoryFileInputSchema>;

/** The outside services Artemis reaches, each set by administrators with its key. */
export const SERVICES = ['anthropic', 'brave', 'groq', 'openai'] as const;

export const ServiceSchema = z.enum(SERVICES);

export type Service = z.infer<typeof ServiceSchema>;

/** The shortest key a service is given. */
export const MIN_SERVICE_KEY_LENGTH = 8;

/** One outside service, as administrators see it: its key never shows again, its end does. */
export const ServiceSettingSchema = z.object({
  service: ServiceSchema,
  configured: z.boolean(),
  /** The last characters of its key, to recognize it. */
  keyHint: z.string().nullable(),
  updatedAt: z.iso.datetime().nullable(),
});

export type ServiceSetting = z.infer<typeof ServiceSettingSchema>;

export const ServiceInputSchema = z.object({
  key: z.string().trim().min(MIN_SERVICE_KEY_LENGTH).max(500),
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

/** The longest recording people dictate at once (what Groq and OpenAI take). */
export const MAX_DICTATION_BYTES = 25 * 1024 * 1024;

/** What the person dictated, as text. */
export const TranscriptionSchema = z.object({ text: z.string() });

export type Transcription = z.infer<typeof TranscriptionSchema>;
