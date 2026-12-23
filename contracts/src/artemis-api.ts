import {
  AssistantHostSchema,
  AssistantValueSchema,
  EntityPointerSchema,
  EntityRefSchema,
  type LiveTopic,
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
   * GET → `ConversationSummary[]`, the account's conversations, the main one included, latest
   * first; DELETE → 204: deletes every conversation of the account, with its files.
   */
  conversations: '/api/conversations',
  /**
   * GET → `Conversation`: the account's main conversation, the one the assistant's page shows,
   * created empty when it does not exist yet.
   */
  mainConversation: '/api/conversations/main',
  /**
   * GET → `Conversation`, with the messages of the version shown, of any of the account's
   * conversations; PATCH `ConversationUpdate` → `ConversationSummary` and DELETE → 204, with its
   * files.
   */
  conversation: '/api/conversations/:conversationId',
  /**
   * POST `TurnInput` → the answer, streamed as the AI SDK's UI message chunks (server-sent
   * events): to a message (new, or an edited one), or an answer again. A first message to an
   * unknown id (a UUID the client chose) starts a side conversation under it. A steer (while an
   * answer is written) → 204: it joins that answer; 409 when none is being written.
   */
  turns: '/api/conversations/:conversationId/turns',
  /**
   * GET → the answer being written, streamed from its start as `turns` streams it (204 when
   * none); DELETE → 204: stops it, keeping what was written.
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
   * GET → `ConversationCompaction`: the compaction of the version shown (its status, its budget and
   * its compacted spans), for an administrator with developer mode on (403 otherwise).
   */
  compaction: '/api/conversations/:conversationId/compaction',
  /**
   * GET → `RawMessage`: a person's message (or a steer) as the model is given it, tags included,
   * for an administrator with developer mode on (403 otherwise).
   */
  rawMessage: '/api/conversations/:conversationId/messages/:messageId/raw',
  /** POST multipart (`file`) → `ConversationFile`: a file to attach to the next message. */
  files: '/api/files',
  /** GET → the file's content: an attachment, or a file the assistant made. */
  fileContent: '/api/files/:fileId/content',
  /**
   * POST multipart (`audio`, a recording) → `Transcription`: what the person dictated, as text,
   * when dictation is transcribed once recorded (Melious).
   */
  transcriptions: '/api/transcriptions',
  /**
   * POST → `TranscriptionSession`: a short-lived secret opening a live transcription with the
   * provider, when dictation is written as it is spoken (OpenAI).
   */
  transcriptionSessions: '/api/transcriptions/sessions',
  /** GET → `Preferences`; PUT `Preferences` → `Preferences`: the account's own. */
  preferences: '/api/preferences',
  /**
   * GET → `MemoryFile[]`, by name; DELETE → 204: forgets everything about the account. Memory
   * files are kept on the core storage.
   */
  memoryFiles: '/api/memory-files',
  /**
   * GET → `MemoryFileContent`; PUT `MemoryFileInput` → `MemoryFile`; DELETE → 204: one file of
   * the assistant's memory.
   */
  memoryFile: '/api/memory-files/:name',
  /**
   * GET → `Skill[]`, the account's skills by name; POST multipart (`file`: a `.zip` of the skill's
   * folder, or its `SKILL.md` alone) → `Skill`, in place of the account's skill of the same name.
   */
  skills: '/api/skills',
  /** PATCH `SkillUpdate` → `Skill`; DELETE → 204: one skill of the account. */
  skill: '/api/skills/:skillId',
  /** GET → `ServiceSetting[]`, for administrators of the platform's apps only. */
  services: '/api/settings/services',
  /** PUT `ServiceInput` → `ServiceSetting`: a key added (or replaced, for one-key services); DELETE → 204: every key of one outside service. */
  service: '/api/settings/services/:service',
  /** DELETE → `ServiceSetting`: one key of an outside service, by its id. */
  serviceKey: '/api/settings/services/:service/keys/:keyId',
  /** PUT `ServiceRegionInput` → `ServiceSetting`: where a regional service's inference is kept. Administrators only. */
  serviceRegion: '/api/settings/services/:service/region',
  /** GET → `FeatureSetting[]`: who does each feature. Administrators only. */
  features: '/api/settings/features',
  /** PUT `FeatureInput` → `FeatureSetting[]`: the provider of one feature. Administrators only. */
  feature: '/api/settings/features/:feature',
  /** GET → `ModelSettings`; PUT `ModelSelectionInput` → `ModelSettings`: the models the keys give, and the one that answers. Administrators only. */
  models: '/api/settings/models',
  /** GET `?query=&count=` → `ImageResult[]`: pictures found on the web. */
  imageSearch: '/api/visuals/images',
  /** GET → a picture found on the web, served by Artemis (never fetched by the browser). */
  picture: '/api/visuals/pictures/:pictureId',
  /** GET `?name=&link=` → `ProductLookup`: a product's page and picture. */
  productLookup: '/api/visuals/products',
  /** GET → a site's small icon (`/favicon.ico`), served by Artemis: a source's badge shows it. */
  favicon: '/api/visuals/favicons/:host',
  /**
   * GET `SearchQuery` (`?q=&kind=`) → `SearchResults`: the account's conversations (by title) and
   * the messages of those conversations matching the query; with none, the latest conversations.
   */
  search: '/api/search',
} as const;

/**
 * The live-update topics of Artemis's own data (see the SDK's live updates): each is the root of
 * its query keys in the clients, reported by the server when that data changes for the account.
 */
export const ARTEMIS_TOPICS = {
  /** The account's conversations: the list, each one, its messages, the main one included. */
  conversations: 'conversations',
} as const satisfies Record<string, LiveTopic>;

/** What Artemis can do, as administrators set it up: each outside service it reaches. */
export const CapabilitiesSchema = z.object({
  /** A language model's key is set (Melious, Mistral, OpenAI, Anthropic): Artemis answers. */
  assistant: z.boolean(),
  /**
   * Dormice is set: each account has a computer of its own (a sandbox) Artemis runs commands and
   * keeps files and skills on.
   */
  sandbox: z.boolean(),
  /** Brave Search is set: Artemis shows pictures and products. */
  visuals: z.boolean(),
  /**
   * How people dictate: `live`, their words written as they speak (OpenAI); `recorded`, written
   * once they are done (Melious); `null`, not at all.
   */
  dictation: z.enum(['live', 'recorded']).nullable(),
  /** OpenAI is set: Artemis draws and edits pictures (GPT Image). */
  imageGeneration: z.boolean(),
});

export type Capabilities = z.infer<typeof CapabilitiesSchema>;

/** The most entities one message carries. */
export const MAX_MESSAGE_ENTITIES = 10;

/** An entity attached to a message: read when it is sent, Melious given it as it was then. */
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
  /** Its content came as a file (a document of a drive), given to Melious like an attachment. */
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

/** The tools an answer runs: the model provider's own (the web), and Artemis's. */
export const TOOL_NAMES = {
  webSearch: 'web_search',
  webFetch: 'web_fetch',
  /** A command run in the account's sandbox. */
  bash: 'bash',
  /** A file of the sandbox read, written, or changed by replacing text. */
  read: 'read',
  write: 'write',
  edit: 'edit',
  /** A file of the assistant's memory read, written whole, changed, added to or deleted. */
  memoryRead: 'memory_read',
  memoryWrite: 'memory_write',
  memoryReplace: 'memory_replace',
  memoryAppend: 'memory_append',
  memoryDelete: 'memory_delete',
  /** A picture drawn, or edited, by OpenAI's GPT Image. */
  generateImage: 'generate_image',
  /** A message sent to the person while the answer goes on: shown as a message of its own. */
  sendMessage: 'send_message',
  /** A reaction to the person's last message, one emoji: shown under its bubble. */
  react: 'react',
  /** Ends the answer without a message: alone after `react`, or when there is nothing to say. */
  staySilent: 'stay_silent',
  /** The person's entities of a type, through the core (`search` narrows them). */
  findEntities: 'find_entities',
  readEntity: 'read_entity',
  /** What an entity that is a file holds, included when it is a supported text or image file. */
  readEntityFile: 'read_entity_file',
  /** A type's data schema, operations, and what the person allowed. */
  describeEntityType: 'describe_entity_type',
  /** Changes to entities: each confirmed by the person first. */
  createEntity: 'create_entity',
  updateEntity: 'update_entity',
  deleteEntity: 'delete_entity',
  /** One of a type's own operations taking input (writing an email): allowed first by the person unless it only needs `write`. */
  runEntityOperation: 'run_entity_operation',
  /** An action of the page the person writes from (the assistant's dock): run by that page. */
  pageAction: 'page_action',
  /** Finds earlier summaries of a conversation whose earlier turns were compacted. */
  searchSummaries: 'search_summaries',
  /** The full text of one summary, with what its turns did. */
  readSummary: 'read_summary',
  /** Finds the verbatim text of compacted turns. */
  searchTurns: 'search_turns',
  /** The verbatim text of compacted turns, by id. */
  readTurns: 'read_turns',
} as const;

/** How long a change waits for the person to confirm it: unconfirmed, it is refused. */
export const CONFIRMATION_TIMEOUT_MS = 10 * 60 * 1000;

/** How long a page action waits for its page: past it, the page is taken as gone. */
export const PAGE_ACTION_TIMEOUT_MS = 30 * 1000;

export const ENTITY_CHANGE_OPERATIONS = ['create', 'update', 'delete', 'operate'] as const;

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
  /** What changes: every field of a new entity, or of an email sent; those an update changes; none for a delete. */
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

export const ANSWER_STATUSES = ['running', 'complete', 'stopped', 'failed'] as const;

export type AnswerStatus = (typeof ANSWER_STATUSES)[number];

export const ConversationSummarySchema = z.object({
  id: z.string(),
  /** Named after its first message once answered; `null` until then. */
  title: z.string().nullable(),
  /** Whether it is the account's main conversation, the one the assistant's page shows. */
  isMain: z.boolean(),
  updatedAt: z.iso.datetime(),
  /** An answer is being written. */
  running: z.boolean(),
  /** An answer ended while no page followed it, and no page showed it since. */
  unread: z.boolean(),
});

export type ConversationSummary = z.infer<typeof ConversationSummarySchema>;

/** An Artemis conversation renamed. */
export const ConversationUpdateSchema = z.object({
  title: z.string().trim().min(1).max(200),
});

export type ConversationUpdate = z.infer<typeof ConversationUpdateSchema>;

/** The longest message people send. */
export const MAX_MESSAGE_LENGTH = 100_000;

/** What a message or a steer carries: its text, its files and the entities it attaches. */
const SentContentShape = {
  text: z.string().trim().max(MAX_MESSAGE_LENGTH),
  fileIds: z.array(z.string()).max(MAX_ATTACHMENTS).default([]),
  entities: z.array(AttachedEntitySchema).max(MAX_MESSAGE_ENTITIES).default([]),
};

/** Something to send: some text, a file or an entity (the same check for a message and a steer). */
const hasSomethingToSend = (input: { text: string; fileIds: string[]; entities: unknown[] }) =>
  input.text !== '' || input.fileIds.length > 0 || input.entities.length > 0;

const SOMETHING_TO_SEND = { message: 'Write something, or attach a file.', path: ['text'] };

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
      ...SentContentShape,
      /** Written in the assistant's dock: the page it is written from. */
      page: TurnPageSchema.optional(),
    })
    .refine(hasSomethingToSend, SOMETHING_TO_SEND),
  /**
   * Written while an answer is being written: it joins the answer between its steps, as the
   * person's message, without a new message (see `data-steer`). Same content as a message.
   */
  z
    .object({
      kind: z.literal('steer'),
      /** The client's name for it: its `data-queued` and `data-steer` parts carry it. */
      id: z.uuid().optional(),
      ...SentContentShape,
    })
    .refine(hasSomethingToSend, SOMETHING_TO_SEND),
  z.object({
    kind: z.literal('retry'),
    /** The answer to write again. */
    messageId: z.string(),
  }),
]);

export type TurnInput = z.input<typeof TurnInputSchema>;

export const BranchSelectionSchema = z.object({
  /** The version to show: the conversation goes on from it, by its latest answers. */
  messageId: z.string(),
});

export type BranchSelection = z.infer<typeof BranchSelectionSchema>;

/** How one account likes Artemis. */
export const PreferencesSchema = z.object({
  /** Whether the assistant remembers what the account tells it, across conversations. */
  memory: z.boolean(),
  /**
   * Developer mode, for an administrator of the platform's apps: their conversations show where
   * each compacted span of turns is, and what it holds. Off unless they turn it on.
   */
  developerMode: z.boolean(),
});

export type Preferences = z.infer<typeof PreferencesSchema>;

/** One tool call of a compacted span: what it was given, and how it ended. */
export const CompactionLedgerEntrySchema = z.object({
  /** The turn's ordinal on the version the span was made on. */
  turn: z.number().int().positive(),
  tool: z.string(),
  input: z.string(),
  /** `done`, `failed: …`, or `attached` for a file the person sent. */
  outcome: z.string(),
});

export type CompactionLedgerEntry = z.infer<typeof CompactionLedgerEntrySchema>;

/**
 * A span of turns the model no longer sees verbatim: summarised, and kept as the summary. Shown to
 * administrators in developer mode.
 */
export const CompactionGroupSchema = z.object({
  /** Its short id, as the model names it (`s-` and five characters). */
  id: z.string(),
  /** The last message of the span: the group ends after it. */
  endMessageId: z.string(),
  firstTurn: z.number().int().positive(),
  lastTurn: z.number().int().positive(),
  small: z.string(),
  detailed: z.string(),
  keywords: z.array(z.string()),
  ledger: z.array(CompactionLedgerEntrySchema),
  /** The model that wrote the summary. */
  model: z.string(),
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  createdAt: z.iso.datetime(),
});

export type CompactionGroup = z.infer<typeof CompactionGroupSchema>;

/**
 * What the next request of a version weighs, as compaction counts it: estimated from the text, so
 * it is the figure the trigger is compared with, not the provider's count.
 */
export const CompactionBudgetSchema = z.object({
  /** The prompt of the next request: its kept turns, the summaries shown, and the overhead. */
  tokens: z.number().int().nonnegative(),
  /** The kept turns, verbatim. */
  turnTokens: z.number().int().nonnegative(),
  /** The summaries shown to the model. */
  summaryTokens: z.number().int().nonnegative(),
  /** The system prompt and the tools. */
  overheadTokens: z.number().int().nonnegative(),
  /** The prompt size at which an answer's end compacts. */
  triggerTokens: z.number().int().positive(),
  /** The model's window. */
  windowTokens: z.number().int().positive(),
  /** The full turns kept verbatim. */
  turns: z.number().int().nonnegative(),
  /** The full turns the spans cover. */
  compactedTurns: z.number().int().nonnegative(),
  /** The summaries shown to the model. */
  summariesShown: z.number().int().nonnegative(),
  /** Whether the kept turns can be compacted now: a single full turn cannot. */
  compactable: z.boolean(),
});

export type CompactionBudget = z.infer<typeof CompactionBudgetSchema>;

/** `idle`, `compacting` (a span is being written), or `paused` after repeated failures. */
export const CompactionStatusSchema = z.enum(['idle', 'compacting', 'paused']);

export type CompactionStatus = z.infer<typeof CompactionStatusSchema>;

/** A person's message as the model is given it, for developer mode. */
export const RawMessageSchema = z.object({ content: z.string() });

export type RawMessage = z.infer<typeof RawMessageSchema>;

/** The compaction of a conversation's version shown, for developer mode. */
export const ConversationCompactionSchema = z.object({
  status: CompactionStatusSchema,
  budget: CompactionBudgetSchema,
  spans: z.array(CompactionGroupSchema),
});

export type ConversationCompaction = z.infer<typeof ConversationCompactionSchema>;

/** The home folder of an account's sandbox: relative paths start there. */
export const SANDBOX_HOME = '/home/user';

/**
 * The folder of the sandbox the files people attach are copied to, each in a folder of its own:
 * `attachments/<file id>/<name>`.
 */
export const ATTACHMENTS_FOLDER = `${SANDBOX_HOME}/attachments`;

/** The folder of the sandbox holding the account's skills: a folder each, with its `SKILL.md`. */
export const SKILLS_FOLDER = `${SANDBOX_HOME}/skills`;

/** The longest file of the assistant's memory, in characters. */
export const MAX_MEMORY_FILE_LENGTH = 100_000;

/** The most files the assistant's memory of an account holds. */
export const MAX_MEMORY_FILES = 500;

/**
 * The file of memory that says who the person is and how they like answers: the system context
 * gives it whole, again each time it changes; the others are read when they help.
 */
export const MEMORY_PROFILE_FILE = 'profile.md';

/**
 * The file of memory that holds the assistant's persona for the account: who it is and how it
 * answers. It starts as the default persona. Given whole in the system context, like the profile.
 */
export const MEMORY_PERSONA_FILE = 'persona.md';

/** A file of memory's name: one name, no folder. */
export const MemoryFileNameSchema = z
  .string()
  .normalize()
  .regex(/^[\p{L}\p{N}_][\p{L}\p{N}._-]{0,99}$/u);

/**
 * A file of the assistant's memory of an account: the assistant writes there what it learns of the
 * person, with its memory tools.
 */
export const MemoryFileSchema = z.object({
  name: z.string(),
  /** How many times it was written. */
  revision: z.number().int().positive(),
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
export const SERVICES = [
  'melious',
  'mistral',
  'brave',
  'exa',
  'openai',
  'anthropic',
  'dormice',
  'typesafe',
] as const;

export const ServiceSchema = z.enum(SERVICES);

export type Service = z.infer<typeof ServiceSchema>;

/** The shortest key a service is given. */
export const MIN_SERVICE_KEY_LENGTH = 8;

/**
 * How many keys each outside service takes. Brave Search takes three: one with no credits left
 * hands over to the next, so the credit error only comes when all of them are spent.
 */
export const SERVICE_KEY_LIMITS: Record<Service, number> = {
  melious: 1,
  mistral: 1,
  brave: 3,
  exa: 1,
  openai: 1,
  anthropic: 1,
  dormice: 1,
  typesafe: 1,
};

/** The services an administrator hosts: they are reached at an address set with their key. */
export const SELF_HOSTED_SERVICES: readonly Service[] = ['dormice'];

/** The model providers whose inference administrators may keep to a region, at a higher price. */
export const REGIONAL_SERVICES: readonly Service[] = ['mistral'];

/** Where inference may be kept to; no region chosen (`null`) lets the provider place it. */
export const InferenceRegionSchema = z.enum(['eu', 'us']);

export type InferenceRegion = z.infer<typeof InferenceRegionSchema>;

/** What inference kept to a region costs, times the list price. */
export const REGIONAL_PRICE_FACTOR = 1.1;

/** One key of an outside service, as administrators see it: its key never shows again, its end does. */
export const ServiceKeySchema = z.object({
  id: z.string(),
  /** The last characters of the key, to recognize it. */
  keyHint: z.string(),
  updatedAt: z.iso.datetime(),
});

export type ServiceKey = z.infer<typeof ServiceKeySchema>;

/** One outside service, as administrators see it: its keys in the order Artemis uses them. */
export const ServiceSettingSchema = z.object({
  service: ServiceSchema,
  keys: z.array(ServiceKeySchema),
  /** How many keys the service takes (`SERVICE_KEY_LIMITS`). */
  limit: z.number().int().positive(),
  /** Where a self-hosted service is reached (`SELF_HOSTED_SERVICES`); `null` for the others. */
  url: z.string().nullable(),
  /** Where its inference is kept (`REGIONAL_SERVICES`); `null`: wherever it places it. */
  region: InferenceRegionSchema.nullable(),
});

export type ServiceSetting = z.infer<typeof ServiceSettingSchema>;

export const ServiceInputSchema = z.object({
  key: z.string().trim().min(MIN_SERVICE_KEY_LENGTH).max(500),
  /** A self-hosted service's address, required for those (`SELF_HOSTED_SERVICES`). */
  url: WebUrlSchema.optional(),
});

export type ServiceInput = z.input<typeof ServiceInputSchema>;

export const ServiceRegionInputSchema = z.object({ region: InferenceRegionSchema.nullable() });

export type ServiceRegionInput = z.infer<typeof ServiceRegionInputSchema>;

/** The outside services that run language models: each one's key gives its models. */
export const MODEL_PROVIDERS = [
  'melious',
  'mistral',
  'openai',
  'anthropic',
] as const satisfies readonly Service[];

export type ModelProviderId = (typeof MODEL_PROVIDERS)[number];

/**
 * Who does a feature: an outside service, or `builtin`, the answering model's own provider (only
 * for web search, which some have).
 */
export const FeatureProviderSchema = z.enum([...SERVICES, 'builtin']);

export type FeatureProvider = z.infer<typeof FeatureProviderSchema>;

/** The model providers that search the web themselves: `builtin` is offered with their models. */
export const BUILTIN_SEARCH_SERVICES: readonly Service[] = ['anthropic', 'melious', 'openai'];

/**
 * What an outside service does for Artemis, besides answering (that is the model chosen): each
 * with those that can, the first of them used until an administrator chooses.
 */
export const FEATURE_PROVIDERS = {
  dictation: ['openai', 'melious'],
  images: ['openai'],
  visuals: ['brave'],
  /** Searching the web and reading pages. A model without its own search gets Brave or Exa. */
  webSearch: ['builtin', 'brave', 'exa'],
  sandbox: ['dormice'],
} as const satisfies Record<string, readonly FeatureProvider[]>;

export type Feature = keyof typeof FEATURE_PROVIDERS;

export const FEATURES = Object.keys(FEATURE_PROVIDERS) as [Feature, ...Feature[]];

export const FeatureSchema = z.enum(FEATURES);

/** Everything a service can do for Artemis: what its provider is offered for. */
export function featuresOf(service: Service): ('chat' | 'reasoning' | Feature)[] {
  const chat = (MODEL_PROVIDERS as readonly Service[]).includes(service) ? (['chat'] as const) : [];
  const router = (REASONING_ROUTERS as readonly Service[]).includes(service)
    ? (['reasoning'] as const)
    : [];
  return [
    ...chat,
    ...router,
    ...FEATURES.filter((feature) => {
      const providers: readonly FeatureProvider[] = FEATURE_PROVIDERS[feature];
      return (
        providers.includes(service) ||
        (providers.includes('builtin') && BUILTIN_SEARCH_SERVICES.includes(service))
      );
    }),
  ];
}

export const FeatureSettingSchema = z.object({
  feature: FeatureSchema,
  /** Those that can do it now. */
  providers: z.array(FeatureProviderSchema),
  /** The one doing it (`null`: none can). */
  selected: FeatureProviderSchema.nullable(),
});

export type FeatureSetting = z.infer<typeof FeatureSettingSchema>;

export const FeatureInputSchema = z.object({ provider: FeatureProviderSchema });

export type FeatureInput = z.infer<typeof FeatureInputSchema>;

/** The services that pick how hard a model reasons, message by message. */
export const REASONING_ROUTERS = ['typesafe'] as const satisfies readonly Service[];

/** What a model does for Artemis. */
export const MODEL_ROLES = ['chat'] as const;

export type ModelRole = (typeof MODEL_ROLES)[number];

/** A model's prices per million tokens, as of `asOf` (`YYYY-MM-DD`): read from its provider when it lists them, else Artemis's record. */
export const ModelPriceSchema = z.object({
  currency: z.enum(['USD', 'EUR']),
  input: z.number().nonnegative(),
  output: z.number().nonnegative(),
  cachedInput: z.number().nonnegative().nullable(),
  asOf: z.string(),
});

export type ModelPrice = z.infer<typeof ModelPriceSchema>;

/**
 * A model an administrator can choose, named `provider:id` (`ref`). Conversations keep their ref;
 * one without a provider (`glm-5.3-flash`, from before there were several) is Melious's.
 */
/** How hard a model reasons before answering, from not at all to as much as it can. */
export const REASONING_LEVELS = ['none', 'low', 'medium', 'high', 'xhigh', 'max'] as const;

export type ReasoningLevel = (typeof REASONING_LEVELS)[number];

/** How many of a model's levels are offered: its lowest ones. */
export const OFFERED_REASONING_LEVELS = 3;

/** A level, or `auto`: a decision model picks one for each message (`REASONING_ROUTERS`). */
export const ReasoningChoiceSchema = z.enum([...REASONING_LEVELS, 'auto']);

export type ReasoningChoice = z.infer<typeof ReasoningChoiceSchema>;

export const ModelOptionSchema = z.object({
  ref: z.string(),
  provider: z.enum(MODEL_PROVIDERS),
  name: z.string(),
  /** What can be chosen for it: its lowest levels, then `auto` while a decision model is set. */
  reasoningChoices: z.array(ReasoningChoiceSchema),
  /** How hard it reasons before answering: the choice made for it. */
  reasoning: ReasoningChoiceSchema,
  role: z.enum(MODEL_ROLES),
  /** `null` when the provider publishes none and Artemis has none on record. */
  price: ModelPriceSchema.nullable(),
});

export type ModelOption = z.infer<typeof ModelOptionSchema>;

/** The models the keys set give, and the one chosen for each role (`null`: the first of its role). */
export const ModelSettingsSchema = z.object({
  models: z.array(ModelOptionSchema),
  selected: z.object({ chat: z.string().nullable() }),
});

export type ModelSettings = z.infer<typeof ModelSettingsSchema>;

export const ModelSelectionInputSchema = z
  .object({
    /** The model new conversations get. */
    chat: z.string().min(1).max(200).optional(),
    /** How hard one model reasons, for every conversation it answers. */
    reasoning: z
      .object({ ref: z.string().min(1).max(200), level: ReasoningChoiceSchema })
      .optional(),
  })
  .refine(
    (input) => input.chat !== undefined || input.reasoning !== undefined,
    'Nothing to change.',
  );

export type ModelSelectionInput = z.infer<typeof ModelSelectionInputSchema>;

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

/** A live transcription to open: its secret, good until it expires (Unix seconds). */
export const TranscriptionSessionSchema = z.object({
  secret: z.string().min(1),
  expiresAt: z.number().int(),
});

export type TranscriptionSession = z.infer<typeof TranscriptionSessionSchema>;

/** The longest recording people dictate at once (what Melious takes). */
export const MAX_DICTATION_BYTES = 25 * 1024 * 1024;

/** What the person dictated, as text. */
export const TranscriptionSchema = z.object({ text: z.string() });

export type Transcription = z.infer<typeof TranscriptionSchema>;
