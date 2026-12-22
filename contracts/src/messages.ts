import type { UIMessage, UIMessageChunk } from 'ai';
import { z } from 'zod';
import {
  ANSWER_STATUSES,
  ConversationFileSchema,
  ConversationSummarySchema,
  MessageEntitySchema,
  REASONING_LEVELS,
  TOOL_NAMES,
  ToolResultSchema,
  WaitSchema,
} from './artemis-api';

/*
 * The messages of a conversation, in the AI SDK's UI message format: what `GET` of a
 * conversation gives, and what an answer streams (its UI message chunks, as server-sent events),
 * so any client of the AI SDK reads them.
 */

/** The key of Artemis's own data in a part's provider metadata. */
export const ARTEMIS_METADATA_KEY = 'artemis';

/**
 * When a part was written: its start, and its end (a tool's, once its result came back), `null`
 * while it goes on. A text or reasoning part keeps it in `providerMetadata.artemis`; a tool its
 * start in `callProviderMetadata.artemis`, its end in `resultProviderMetadata.artemis`.
 */
export const PartTimingSchema = z.object({
  startedAt: z.iso.datetime().nullable().optional(),
  endedAt: z.iso.datetime().nullable().optional(),
  /** A tool's: how long it waited behind the other calls of its request before it ran. */
  queuedMs: z.number().int().nonnegative().optional(),
});

export type PartTiming = z.infer<typeof PartTimingSchema>;

const TimingMetadataSchema = z.object({ [ARTEMIS_METADATA_KEY]: PartTimingSchema }).optional();

/** The decision model asked how hard to reason: what it chose, and when it was asked. */
export const EffortChoiceSchema = z.object({
  /** `null` when it didn't answer: the model's default held. */
  level: z.enum(REASONING_LEVELS).nullable(),
  startedAt: z.iso.datetime(),
  endedAt: z.iso.datetime(),
});

export type EffortChoice = z.infer<typeof EffortChoiceSchema>;

/** What Artemis reads before the model is asked, and when: written once for each message. */
export const PreparationSchema = z.object({
  /** The person's memory and skills were read too, from their computer. */
  computer: z.boolean(),
  startedAt: z.iso.datetime(),
  endedAt: z.iso.datetime(),
});

export type Preparation = z.infer<typeof PreparationSchema>;

/** What a message carries besides its parts: its place in the conversation, and an answer's state. */
export const MessageMetadataSchema = z.object({
  /** The message it follows (`null` for the first). */
  parentId: z.string().nullable(),
  /** Every version of this message (its own id among them), oldest first. */
  versionIds: z.array(z.string()).min(1),
  createdAt: z.iso.datetime(),
  /** Answers only: the model that wrote it. */
  model: z.string().optional(),
  /** Answers only. */
  status: z.enum(ANSWER_STATUSES).optional(),
  /** Answers only: why it failed, when it did. */
  error: z.string().nullable().optional(),
  /** Answers only: how long its prompt was, in tokens, at its last request. */
  promptTokens: z.number().int().nonnegative().nullable().optional(),
  /** Answers only: none when the message's context was already written. */
  preparation: PreparationSchema.optional(),
  /** Answers only, of a model left on automatic reasoning. */
  effortChoice: EffortChoiceSchema.optional(),
});

export type MessageMetadata = z.infer<typeof MessageMetadataSchema>;

/** What an answer waits for (the person to confirm a change, a page to act), and whether it still does. */
export const WaitDataSchema = z.object({ wait: WaitSchema, open: z.boolean() });

export type WaitData = z.infer<typeof WaitDataSchema>;

/** The conversation got its title, as the answer streams (never kept in a message). */
export const TitleDataSchema = z.object({ title: z.string() });

/**
 * What the person sent while the answer was being written: a steer, shown in the answer where it
 * joined it (between two of its steps, or at its end). `at` is when it was sent.
 */
export const SteerDataSchema = z.object({
  /** What the client named it (the server's name for one sent without). */
  id: z.string(),
  text: z.string(),
  fileIds: z.array(z.string()),
  entities: z.array(MessageEntitySchema),
  at: z.iso.datetime(),
});

export type SteerData = z.infer<typeof SteerDataSchema>;

/**
 * A file of the sandbox an answer shows (a `sandbox:` link): its path, and the copy of it kept with
 * the conversation, `null` when it could not be read.
 */
export const SharedFileDataSchema = z.object({
  path: z.string(),
  file: ConversationFileSchema.nullable(),
});

export type SharedFileData = z.infer<typeof SharedFileDataSchema>;

/**
 * Artemis's data parts: `data-entity`, an entity attached to a person's message; `data-wait`
 * (its id the wait's), what an answer being written waits for; `data-title`, streamed only;
 * `data-queued`, what the person sent that waits for the answer's step to end; `data-steer`, the
 * same once the answer took it in; `data-file`, a file of the sandbox the answer shows.
 */
export type ArtemisDataParts = {
  entity: z.infer<typeof MessageEntitySchema>;
  wait: WaitData;
  title: z.infer<typeof TitleDataSchema>;
  queued: SteerData;
  steer: SteerData;
  file: SharedFileData;
};

export type ToolName = (typeof TOOL_NAMES)[keyof typeof TOOL_NAMES];

/** Every tool, as its part shows it: what it was given, and what came of it. */
export type ArtemisTools = {
  [Name in ToolName]: {
    input: Record<string, unknown>;
    output: z.infer<typeof ToolResultSchema>;
  };
};

export type ArtemisUIMessage = UIMessage<MessageMetadata, ArtemisDataParts, ArtemisTools>;

export type ArtemisUIMessagePart = ArtemisUIMessage['parts'][number];

export type ArtemisUIMessageChunk = UIMessageChunk<MessageMetadata, ArtemisDataParts>;

const PART_STATES = ['streaming', 'done'] as const;

const TOOL_STATES = [
  'input-streaming',
  'input-available',
  'output-available',
  'output-error',
] as const;

/** The parts whose type is one name: told apart by it. */
const NamedPartSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('text'),
    text: z.string(),
    state: z.enum(PART_STATES).optional(),
    providerMetadata: TimingMetadataSchema,
  }),
  z.object({
    type: z.literal('reasoning'),
    text: z.string(),
    state: z.enum(PART_STATES).optional(),
    providerMetadata: TimingMetadataSchema,
  }),
  /** A page the text before it cites. */
  z.object({
    type: z.literal('source-url'),
    sourceId: z.string(),
    url: z.string(),
    title: z.string().optional(),
  }),
  /** A file attached to a person's message: `url` is its content (`fileContent`). */
  z.object({
    type: z.literal('file'),
    mediaType: z.string(),
    filename: z.string().optional(),
    url: z.string(),
  }),
  z.object({
    type: z.literal('data-entity'),
    id: z.string().optional(),
    data: MessageEntitySchema,
  }),
  z.object({ type: z.literal('data-wait'), id: z.string().optional(), data: WaitDataSchema }),
  z.object({ type: z.literal('data-queued'), id: z.string().optional(), data: SteerDataSchema }),
  z.object({ type: z.literal('data-steer'), id: z.string().optional(), data: SteerDataSchema }),
  z.object({ type: z.literal('data-file'), id: z.string().optional(), data: SharedFileDataSchema }),
]);

/*
 * A tool's part: its type names the tool (`tool-web_search`). A discriminated union can't tell
 * it by a template literal (zod throws on the first parse), so it stands beside the others.
 */
const ToolPartSchema = z.object({
  type: z.templateLiteral(['tool-', z.enum(Object.values(TOOL_NAMES) as [ToolName])]),
  toolCallId: z.string(),
  state: z.enum(TOOL_STATES),
  input: z.record(z.string(), z.unknown()).optional(),
  output: ToolResultSchema.optional(),
  errorText: z.string().optional(),
  /** A tool the model's provider ran itself (Claude's web search). */
  providerExecuted: z.boolean().optional(),
  callProviderMetadata: TimingMetadataSchema,
  resultProviderMetadata: TimingMetadataSchema,
});

/** The parts Artemis writes, as `GET` of a conversation gives them. */
export const MessagePartSchema = z.union([NamedPartSchema, ToolPartSchema]);

const ArtemisUIMessageSchema = z.object({
  id: z.string(),
  role: z.enum(['user', 'assistant']),
  metadata: MessageMetadataSchema,
  parts: z.array(MessagePartSchema),
});

/** A tool's part: its type names the tool (`tool-web_search`). */
export type ToolPart = Extract<ArtemisUIMessagePart, { type: `tool-${string}` }>;

export function isToolPart(part: ArtemisUIMessagePart): part is ToolPart {
  return part.type.startsWith('tool-');
}

/** The tool a part shows. */
export function toolNameOf(part: ToolPart): ToolName {
  return part.type.slice('tool-'.length) as ToolName;
}

/** When a part was written (see `PartTimingSchema`): nothing known for a part without times. */
export function partTiming(part: ArtemisUIMessagePart): PartTiming {
  const of = (metadata: unknown): PartTiming => {
    const timing = (metadata as Record<string, unknown> | undefined)?.[ARTEMIS_METADATA_KEY];
    const parsed = PartTimingSchema.safeParse(timing);
    return parsed.success ? parsed.data : {};
  };
  if (isToolPart(part)) {
    const started = of(part.callProviderMetadata);
    const ended = 'resultProviderMetadata' in part ? of(part.resultProviderMetadata) : {};
    return {
      startedAt: started.startedAt ?? null,
      endedAt: ended.endedAt ?? null,
      ...(ended.queuedMs !== undefined && { queuedMs: ended.queuedMs }),
    };
  }
  if (part.type === 'text' || part.type === 'reasoning') return of(part.providerMetadata);
  return {};
}

/**
 * `ArtemisUIMessage`, checked: its parts as `MessagePartSchema` gives them (the AI SDK's own
 * types are wider than the zod schema can say).
 */
export const UIMessageSchema = ArtemisUIMessageSchema.transform(
  (message) => message as unknown as ArtemisUIMessage,
);

/** A conversation, with the messages of the version shown, first message first. */
export const ConversationSchema = ConversationSummarySchema.extend({
  messages: z.array(UIMessageSchema),
});

export type Conversation = z.infer<typeof ConversationSchema>;
