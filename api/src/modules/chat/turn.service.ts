import { APIError, APIUserAbortError } from '@anthropic-ai/sdk';
import type {
  Message as ClaudeMessage,
  ContentBlock,
  SkillParams,
  ToolResultBlockParam,
  ToolUseBlock,
  Usage,
} from '@anthropic-ai/sdk/resources/messages';
import type { AppSession } from '@ismou-workspace/app-server';
import {
  type AssistantPart,
  type ConversationFile,
  type Effort,
  MAX_ATTACHMENT_BYTES,
  TOOL_NAMES,
  type ToolResult,
  type TurnInputSchema,
  type TurnPage,
  type TurnStarted,
} from '@ismou-workspace/artemis-contracts';
import { type EntityTypeDefinition, entityFileOf, entityTitleOf } from '@ismou-workspace/contracts';
import type { Logger } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import type { z } from 'zod';
import { partOfBlock } from '../conversations/answer-parts';
import type {
  ConversationRecord,
  ConversationRepository,
} from '../conversations/conversation.repository';
import { conversationNotFound, turnRunning } from '../conversations/conversation.service';
import type {
  AnswerRecord,
  MessageRecord,
  MessageRepository,
  PersonMessageRecord,
} from '../conversations/message.repository';
import type {
  AnswerContent,
  AnswerStep,
  Attachment,
  BlockTime,
  EntitySnapshot,
  GivenProjectFile,
  PersonContent,
} from '../conversations/message-content';
import { createMessageTree } from '../conversations/message-tree';
import { EntityCallError, type EntityGateway } from '../entities/entity.gateway';
import type { ConversationFileRecord } from '../files/conversation-file.repository';
import type { ConversationFileService } from '../files/conversation-file.service';
import type { MemoryService } from '../memory/memory.service';
import type { OpenAiGateway } from '../openai/openai.gateway';
import type { PreferencesService } from '../preferences/preferences.service';
import type { ProjectRecord } from '../projects/project.repository';
import type { ProjectService } from '../projects/project.service';
import type { ProjectFileRecord } from '../projects/project-file.repository';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import type { SkillService } from '../skills/skill.service';
import { type AnthropicClient, CHAT_MODEL } from './anthropic.client';
import { chatTools } from './chat-tools';
import { asText, attachmentModeOf, historyFor } from './conversation-history';
import {
  ENTITY_TYPES_UNAVAILABLE,
  entitiesBlock,
  entityTypesBlock,
  pageBlock,
} from './entity-context';
import type { EntityToolsOptions } from './entity-tool-runner';
import { NO_RESULT, serverToolOutcome } from './server-tool-results';
import { systemPromptFor } from './system-prompt';
import { createToolRunner, type ToolRunner } from './tool-runner';
import { turnContext } from './turn-context';
import type { TurnHandle, TurnRegistry } from './turn-registry';

/**
 * The most requests one answer takes: Claude calling Artemis's tools again and again, or
 * pausing its own, stops there.
 */
export const MAX_REQUESTS_PER_ANSWER = 40;

/** How long naming a conversation may take. */
const TITLE_TIMEOUT_MS = 20_000;

/** The longest title made from the first message itself, when Claude gave none. */
const FALLBACK_TITLE_LENGTH = 60;

/** What answers stopped by the server restarting are left with. */
export const INTERRUPTED_ANSWER_ERROR = 'Artemis stopped while writing this answer.';

const STOPPED_TOOL_ERROR = 'The answer was stopped before this tool ran.';

/** Who asks: the signed-in account. */
export interface Asker {
  accountId: string;
  name: string;
  /**
   * Their app session: Artemis reaches their entities through the core with it. None for a
   * native client's app token, which reaches no entity.
   */
  session?: AppSession;
  /** What they granted Artemis: concrete permissions (`calendar.event:read`). */
  granted?: readonly string[];
}

/** The longest snapshot of an attached entity's data, as JSON characters. */
export const MAX_SNAPSHOT_LENGTH = 20_000;

/** An entity attached to a message, read as it is sent: its snapshot and a file's content. */
interface ReadEntity {
  snapshot: EntitySnapshot;
  content?: { name: string; contentType: string; content: Uint8Array };
}

type TurnInput = z.output<typeof TurnInputSchema>;

type AnswerEnd = { status: 'complete' | 'stopped' | 'failed'; error: string | null };

/** An answer to write, once its messages are saved. */
interface Job {
  apiKey: string;
  conversation: ConversationRecord;
  answer: AnswerRecord;
  person: PersonMessageRecord;
  /** The first message of a conversation without a title: it names it. */
  names: boolean;
  asker: Asker;
  /** The page the message was written from, in the assistant's dock. */
  page: TurnPage | undefined;
}

/** Waits for `promise`, unless `signal` aborts first. */
function untilAborted<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    const abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

/** What Claude's API refused, as people are told it. */
function claudeError(error: APIError): string {
  switch (error.status) {
    case 401:
    case 403:
      return "Claude refused Artemis's key: an administrator checks it in Artemis's settings.";
    case 413:
      return 'This conversation, with its files, is too large for Claude.';
    case 429:
    case 529:
      return 'Claude is busy: try again in a moment.';
    default:
      return `Claude could not answer (error ${error.status ?? 'unknown'}).`;
  }
}

/** How long a request's prompt was, in tokens: what Claude read fresh, from its cache, and into it. */
function promptTokensOf(usage: Usage): number {
  return (
    usage.input_tokens +
    (usage.cache_read_input_tokens ?? 0) +
    (usage.cache_creation_input_tokens ?? 0)
  );
}

/**
 * Whether Claude refused the conversation's container: it expired (30 days at most), and a
 * request without it gets a new one.
 */
function containerRefused(error: unknown): boolean {
  return (
    error instanceof APIError &&
    (error.status === 400 || error.status === 404) &&
    /container/i.test(error.message)
  );
}

/**
 * Whether Claude refused the skills of the conversation's container (one its key can't reach any
 * more): a request without them goes on.
 */
function skillsRefused(error: unknown): boolean {
  return (
    error instanceof APIError &&
    (error.status === 400 || error.status === 404) &&
    /skill/i.test(error.message)
  );
}

/** Blocks Claude wrote, each beside the time it was written (`times[i]` is `blocks[i]`'s). */
interface TimedBlocks {
  blocks: ContentBlock[];
  times: (BlockTime | null)[];
}

/** The blocks of a request that pass `keep`, with their times. */
function timedBlocks(
  blocks: readonly ContentBlock[],
  times: readonly (BlockTime | null | undefined)[],
  keep: (block: ContentBlock, index: number) => boolean = () => true,
): TimedBlocks {
  const kept: TimedBlocks = { blocks: [], times: [] };
  blocks.forEach((block, index) => {
    if (!keep(block, index)) return;
    kept.blocks.push(block);
    kept.times.push(times[index] ?? null);
  });
  return kept;
}

/**
 * What can be given to Claude again of blocks cut short: a call of one of its own tools only
 * with its result, and no reasoning that led to nothing (the answer stopped right after it).
 */
function answerable({ blocks, times }: TimedBlocks): TimedBlocks {
  const answered = new Set(
    blocks.flatMap((block) => ('tool_use_id' in block ? [block.tool_use_id] : [])),
  );
  const kept = timedBlocks(
    blocks,
    times,
    (block) => block.type !== 'server_tool_use' || answered.has(block.id),
  );
  let end = kept.blocks.length;
  while (end > 0 && ['thinking', 'redacted_thinking'].includes(kept.blocks[end - 1]?.type ?? '')) {
    end--;
  }
  return { blocks: kept.blocks.slice(0, end), times: kept.times.slice(0, end) };
}

/** The blocks worth keeping of a request cut short: whole ones, and the text written so far. */
function keptBlocks(
  message: ClaudeMessage | undefined,
  completed: ReadonlySet<number>,
  times: readonly (BlockTime | null)[],
): TimedBlocks {
  return answerable(
    timedBlocks(message?.content ?? [], times, (block, index) =>
      block.type === 'text' ? block.text !== '' : completed.has(index),
    ),
  );
}

/** The step of a request cut short, its calls of Artemis's tools answered as never run. */
function interruptedStep(
  { blocks, times }: TimedBlocks,
  done: Partial<AnswerStep> = {},
): AnswerStep | undefined {
  if (blocks.length === 0) return undefined;
  const results = [...(done.results ?? [])];
  const uploads = done.uploads ?? [];
  const outputs = { ...done.outputs };
  for (const block of blocks) {
    if (block.type !== 'tool_use' || results.some((result) => result.tool_use_id === block.id)) {
      continue;
    }
    results.push({
      type: 'tool_result',
      tool_use_id: block.id,
      content: STOPPED_TOOL_ERROR,
      is_error: true,
    });
    outputs[block.id] = { ...NO_RESULT, error: STOPPED_TOOL_ERROR };
  }
  return { blocks, results, outputs, times, ...(uploads.length > 0 ? { uploads } : {}) };
}

/** The text a delta adds to the part it belongs to, if it is text (or reasoning). */
function deltaText(delta: { type: string; text?: string; thinking?: string }): string | undefined {
  if (delta.type === 'text_delta') return delta.text;
  if (delta.type === 'thinking_delta') return delta.thinking;
  return undefined;
}

/** A conversation's project, with its files as they are now. */
interface JobProject {
  record: ProjectRecord;
  files: ProjectFileRecord[];
}

export interface TurnServiceOptions {
  conversations: ConversationRepository;
  messages: MessageRepository;
  files: Pick<
    ConversationFileService,
    | 'attachable'
    | 'link'
    | 'findMany'
    | 'content'
    | 'keep'
    | 'setClaudeFileId'
    | 'findByName'
    | 'freeName'
  >;
  preferences: Pick<PreferencesService, 'get'>;
  settings: Pick<ServiceSettingsService, 'get' | 'find' | 'capabilities'>;
  memory: Pick<MemoryService, 'enabledFor' | 'run' | 'atStart'>;
  skills: Pick<SkillService, 'forConversation' | 'usable'>;
  openai: Pick<OpenAiGateway, 'drawImage'>;
  projects: Pick<
    ProjectService,
    'getOwned' | 'find' | 'filesOf' | 'content' | 'save' | 'setClaudeFileId'
  >;
  anthropic: AnthropicClient;
  turns: TurnRegistry;
  /** The core's entities, for the person asking. */
  entities: EntityGateway;
  logger: Logger;
}

/**
 * Answers: a message people send (or edit), or an answer written again. The messages are saved
 * at once and the answer is written in the background, request after request while Claude calls
 * Artemis's tools (or pauses its own), every step saved as it ends; pages follow it through the
 * turn registry.
 */
export function createTurnService({
  conversations,
  messages,
  files,
  preferences,
  settings,
  memory,
  skills,
  openai,
  projects,
  anthropic,
  turns,
  entities,
  logger,
}: TurnServiceOptions) {
  /**
   * A new conversation, with what Claude is given in all of it: its system prompt, its tools
   * and its skills. A temporary one not personalized knows nothing of the person; a temporary
   * one is in no project.
   */
  function startConversation(
    asker: Asker,
    input: Extract<TurnInput, { kind: 'message' }>,
    effort: Effort,
  ): ConversationRecord {
    const preferred = preferences.get(asker.accountId);
    const temporary = input.temporary ?? null;
    const personal = temporary !== 'unpersonalized';
    const remembers = personal && preferred.memory;
    const images = settings.capabilities().imageGeneration;
    return conversations.create({
      accountId: asker.accountId,
      projectId:
        input.projectId && !temporary
          ? projects.getOwned(asker.accountId, input.projectId).id
          : null,
      effort,
      systemPrompt: systemPromptFor({
        name: personal ? asker.name : null,
        instructions: personal ? preferred.instructions : '',
        memory: remembers,
        images,
        temporary,
        entities: personal,
      }),
      tools: chatTools({ memory: remembers, images, entities: personal }),
      skills: skills.forConversation(asker.accountId, personal),
      temporary,
    });
  }

  /**
   * Reads the entities attached to a message, as it is sent: each one's data, and a file's
   * content (`MAX_ATTACHMENT_BYTES` at most: past it, its data alone). One out of reach refuses
   * the message.
   */
  async function readAttached(
    asker: Asker,
    input: Extract<TurnInput, { kind: 'message' }>,
  ): Promise<ReadEntity[]> {
    if (input.entities.length === 0) return [];
    const { session } = asker;
    if (!session) {
      throw new HTTPException(403, { message: 'Entities are attached from Artemis’s pages.' });
    }
    let types: EntityTypeDefinition[];
    try {
      types = await entities.types(session);
    } catch (error) {
      throw unreachable(error, 'The entities could not be read');
    }
    const read: ReadEntity[] = [];
    for (const attached of input.entities) {
      const { via, ...ref } = attached;
      const type = types.find((candidate) => candidate.id === ref.type);
      let result: Awaited<ReturnType<EntityGateway['read']>>;
      try {
        if (!type) throw new EntityCallError(404, `No type \`${ref.type}\` now.`);
        result = await entities.read(session, ref, via);
      } catch (error) {
        throw unreachable(error, 'An attached entity can’t be reached any more');
      }
      const title = entityTitleOf(type, result.entity.data) || ref.id;
      const json = JSON.stringify(result.entity.data) ?? 'null';
      const cut = json.length > MAX_SNAPSHOT_LENGTH;
      const file = entityFileOf(type, result.entity.data);
      let content: ReadEntity['content'];
      let fileNote: string | null = null;
      if (file && type.file) {
        const fetched = await entities
          .content(session, ref, type.file.operation, via, MAX_ATTACHMENT_BYTES)
          .catch((error: unknown) => {
            if (!(error instanceof EntityCallError)) throw error;
            fileNote = `Its content could not be read (${error.message}): its data alone is given.`;
            return undefined;
          });
        if (fetched) {
          content = {
            name: file.name || title,
            contentType: file.contentType || fetched.contentType,
            content: fetched.content,
          };
        } else if (!fileNote) {
          fileNote = `Its content is larger than ${MAX_ATTACHMENT_BYTES / (1024 * 1024)} MB: its data alone is given.`;
        }
      }
      read.push({
        snapshot: {
          ...ref,
          via,
          title,
          providerName: result.provider.name,
          file: content !== undefined,
          data: cut ? json.slice(0, MAX_SNAPSHOT_LENGTH) : json,
          cut,
          fileNote,
        },
        content,
      });
    }
    return read;
  }

  /** Checks a turn's input against the conversation, and saves its messages. */
  async function saveMessages(
    asker: Asker,
    record: ConversationRecord | undefined,
    input: TurnInput,
    attachedEntities: readonly ReadEntity[],
  ): Promise<{
    conversation: ConversationRecord;
    person: PersonMessageRecord;
    answer: AnswerRecord;
  }> {
    const tree = createMessageTree(record ? messages.listByConversation(record.id) : []);
    const preferred = preferences.get(asker.accountId);
    const effort = input.effort ?? record?.effort ?? preferred.effort;

    if (input.kind === 'retry') {
      const retried = record && tree.find(input.messageId);
      const person = retried?.parentId ? tree.find(retried.parentId) : undefined;
      if (!record || retried?.author !== 'assistant' || person?.author !== 'person') {
        throw new HTTPException(404, { message: 'Answer not found.' });
      }
      const answer = messages.createAnswer({
        conversationId: record.id,
        parentId: person.id,
        model: CHAT_MODEL,
        effort,
      });
      return { conversation: record, person, answer };
    }

    const parent = input.parentId === null ? undefined : tree.find(input.parentId);
    if (input.parentId !== null && parent?.author !== 'assistant') {
      throw new HTTPException(400, {
        message: 'A message follows an answer, or starts the conversation.',
      });
    }
    if (record?.temporary === 'unpersonalized' && input.entities.length > 0) {
      throw new HTTPException(400, {
        message: 'A temporary chat that knows nothing of you takes no entities.',
      });
    }
    const attached = files.attachable(asker.accountId, record?.id ?? null, input.fileIds);
    const conversation = record ?? startConversation(asker, input, effort);
    files.link(
      attached.map((file) => file.id),
      conversation.id,
    );
    const attachments: Attachment[] = attached.map((file) => ({
      fileId: file.id,
      name: file.name,
      mode: attachmentModeOf(file),
      claudeFileId: null,
    }));
    // An attached entity's content (a drive's document) follows the attachments' way.
    for (const { content } of attachedEntities) {
      if (!content) continue;
      const kept = await files.keep({
        ...content,
        name: files.freeName(conversation.id, content.name),
        accountId: asker.accountId,
        conversationId: conversation.id,
        claudeFileId: null,
      });
      attachments.push({
        fileId: kept.id,
        name: kept.name,
        mode: attachmentModeOf(kept),
        claudeFileId: null,
        fromEntity: true,
      });
    }
    const personal = conversation.temporary !== 'unpersonalized';
    const page = personal ? input.page : undefined;
    const person = messages.createPerson({
      conversationId: conversation.id,
      parentId: input.parentId,
      // Its files are given to Claude, and its context written, as the answer starts.
      content: {
        text: input.text,
        attachments,
        projectFiles: [],
        context: '',
        entities: attachedEntities.map(({ snapshot }) => snapshot),
        ...(page && {
          page: {
            pageId: page.pageId,
            actions: hasPageActions(conversation)
              ? page.context.actions.map(({ name }) => name)
              : [],
          },
        }),
      },
    });
    const answer = messages.createAnswer({
      conversationId: conversation.id,
      parentId: person.id,
      model: CHAT_MODEL,
      effort,
    });
    return { conversation, person, answer };
  }

  /** Names the conversation after its first message, and tells the pages following it. */
  async function nameConversation(job: Job, emit: TurnHandle['emit']): Promise<void> {
    const { text, attachments } = job.person.content;
    let title: string | undefined;
    if (text) {
      title = await anthropic
        .title(job.apiKey, text, AbortSignal.timeout(TITLE_TIMEOUT_MS))
        .catch((error: unknown) => {
          logger.warn({ err: error, conversationId: job.conversation.id }, 'Claude gave no title.');
          return undefined;
        });
    }
    const fallback = text
      ? text.replace(/\s+/g, ' ').slice(0, FALLBACK_TITLE_LENGTH).trim()
      : attachments[0]?.name;
    const named = title ?? fallback;
    const current = conversations.find(job.conversation.id);
    if (!named || !current || current.title !== null) return;
    conversations.update(current.id, { title: named });
    emit({ type: 'title', title: named });
  }

  /**
   * Gives Claude the person's message's files, and writes its context, once: Claude is given it
   * word for word from then on. Each attachment goes to Claude's Files API (a text file that
   * isn't UTF-8 only to its container), and the project's files new or changed since the
   * conversation's earlier messages.
   */
  async function prepare(
    job: Job,
    project: JobProject | undefined,
    signal: AbortSignal,
  ): Promise<PersonContent> {
    const { person, conversation, apiKey } = job;
    const found = new Map(
      files
        .findMany(person.content.attachments.map((attachment) => attachment.fileId))
        .map((file) => [file.id, file]),
    );
    const entries: { attachment: Attachment; file: ConversationFileRecord }[] = [];
    for (const attachment of person.content.attachments) {
      const file = found.get(attachment.fileId);
      if (!file) continue;
      const content = await files.content(file);
      const mode =
        attachment.mode === 'text' && asText(content) === undefined ? 'file' : attachment.mode;
      let claudeFileId = file.claudeFileId;
      if (!claudeFileId) {
        claudeFileId = await anthropic.upload(
          apiKey,
          {
            name: file.name,
            contentType: mode === 'text' ? 'text/plain' : file.contentType,
            content,
          },
          signal,
        );
        files.setClaudeFileId(file.id, claudeFileId);
      }
      entries.push({ attachment: { ...attachment, mode, claudeFileId }, file });
    }

    const projectFiles: GivenProjectFile[] = [];
    if (project) {
      const earlier = new Set(
        createMessageTree(messages.listByConversation(conversation.id))
          .pathTo(person.id)
          .flatMap((message) =>
            message.author === 'person' && message.id !== person.id
              ? message.content.projectFiles.map((given) => given.claudeFileId)
              : [],
          ),
      );
      for (const file of project.files) {
        let claudeFileId = file.claudeFileId;
        if (!claudeFileId) {
          const content = await projects.content(file);
          claudeFileId = await anthropic.upload(
            apiKey,
            { name: file.name, contentType: file.contentType, content },
            signal,
          );
          projects.setClaudeFileId(file.id, claudeFileId);
        }
        if (!earlier.has(claudeFileId)) projectFiles.push({ name: file.name, claudeFileId });
      }
    }

    // A temporary conversation not personalized knows nothing of the person's memory.
    const personal = conversation.temporary !== 'unpersonalized';
    const remembers = personal && memory.enabledFor(conversation.accountId);
    const blocks: string[] = [];
    const { session, granted = [] } = job.asker;
    if (personal && session && hasEntityTools(conversation)) {
      const [types, providers] = await Promise.all([
        entities.types(session),
        entities.providers(session),
      ]).catch((error: unknown) => {
        if (!(error instanceof EntityCallError)) throw error;
        return [undefined, undefined];
      });
      blocks.push(
        types && providers ? entityTypesBlock(types, providers, granted) : ENTITY_TYPES_UNAVAILABLE,
      );
    }
    if (personal && job.page) blocks.push(pageBlock(job.page, hasPageActions(conversation)));
    if (person.content.entities?.length) blocks.push(entitiesBlock(person.content.entities));
    const content: PersonContent = {
      ...person.content,
      attachments: entries.map((entry) => entry.attachment),
      projectFiles,
      context: turnContext({
        now: new Date(),
        capabilities: settings.capabilities(),
        memory: remembers,
        // A conversation starts with the person's memory as it is then: it stays its context.
        remembered:
          remembers && person.parentId === null
            ? memory.atStart(conversation.accountId)
            : undefined,
        attachments: entries,
        project: project && {
          name: project.record.name,
          instructions: project.record.instructions,
          files: project.files,
        },
        blocks,
      }),
    };
    messages.updatePerson(person.id, content);
    return content;
  }

  /** Keeps the files one of Claude's tools made with the conversation; one that fails is left out. */
  async function keepMade(job: Job, fileIds: readonly string[]): Promise<ConversationFile[]> {
    const kept = await Promise.all(
      fileIds.map(async (claudeFileId) => {
        try {
          const made = await anthropic.download(job.apiKey, claudeFileId);
          return await files.keep({
            ...made,
            claudeFileId,
            accountId: job.conversation.accountId,
            conversationId: job.conversation.id,
          });
        } catch (error) {
          logger.warn(
            { err: error, conversationId: job.conversation.id, claudeFileId },
            'A file Claude made could not be kept.',
          );
          return undefined;
        }
      }),
    );
    return kept.filter((file): file is ConversationFile => file !== undefined);
  }

  /** Where one request of an answer stands, as it streams. */
  interface Streaming {
    /** When each block was written, by its index in the message. */
    times: (BlockTime | null)[];
    /** What each of Claude's own tools gave, by the id of its call. */
    outputs: Record<string, ToolResult>;
    /** The files Claude's tools made, being kept. */
    keeping: Promise<void>[];
    /** What was written of the request, when it is cut short. */
    partial: TimedBlocks;
  }

  /**
   * One request to Claude, streamed to the pages following the turn. Returns Claude's whole
   * message; cut short, it throws, with what was written kept in `streaming.partial`.
   */
  async function request(
    job: Job,
    container: string | null,
    loaded: SkillParams[],
    path: readonly MessageRecord[],
    steps: readonly AnswerStep[],
    parts: AssistantPart[],
    handle: TurnHandle,
    streaming: Streaming,
  ): Promise<ClaudeMessage> {
    const { conversation, answer } = job;
    const stream = anthropic.stream(
      job.apiKey,
      {
        model: answer.model,
        effort: answer.effort,
        system: conversation.systemPrompt,
        tools: conversation.tools,
        messages: historyFor(path, steps),
        container,
        skills: loaded,
      },
      handle.signal,
    );
    const { times, outputs } = streaming;
    const partOf = new Map<number, number>();
    const completed = new Set<number>();
    const replace = (index: number, part: AssistantPart) => {
      parts[index] = part;
      handle.emit({ type: 'part', index, part });
    };
    /** A call of one of Claude's tools, and when it was written: in this request, or one paused. */
    const callOf = (toolUseId: string) => {
      const isCall = (block: ContentBlock) =>
        block.type === 'server_tool_use' && block.id === toolUseId;
      const content = stream.currentMessage?.content ?? [];
      const index = content.findIndex(isCall);
      if (index >= 0) return { block: content[index] as ContentBlock, time: times[index] };
      for (const step of steps) {
        const at = step.blocks.findIndex(isCall);
        if (at >= 0) return { block: step.blocks[at] as ContentBlock, time: step.times[at] };
      }
      return undefined;
    };
    /** Shows a call of one of Claude's tools again, now that it has `output`. */
    const answered = (toolUseId: string) => {
      const call = callOf(toolUseId);
      const index = parts.findIndex((part) => part.kind === 'tool' && part.id === toolUseId);
      const part = call && partOfBlock(call.block, outputs[toolUseId], true, call.time);
      if (part && index >= 0) replace(index, part);
    };
    try {
      for await (const event of stream) {
        if (event.type === 'content_block_start') {
          const now = Date.now();
          times[event.index] = { startedAt: now, endedAt: null };
          const outcome = serverToolOutcome(event.content_block);
          if (outcome) {
            // One of Claude's tools answered (its result comes whole): its call ends now.
            const callTime = callOf(outcome.toolUseId)?.time;
            if (callTime) callTime.endedAt = now;
            outputs[outcome.toolUseId] = outcome.output;
            answered(outcome.toolUseId);
            if (outcome.madeFileIds.length > 0) {
              streaming.keeping.push(
                keepMade(job, outcome.madeFileIds).then((made) => {
                  const output = outputs[outcome.toolUseId] ?? NO_RESULT;
                  outputs[outcome.toolUseId] = { ...output, files: made };
                  answered(outcome.toolUseId);
                }),
              );
            }
            continue;
          }
          const part = partOfBlock(event.content_block, undefined, true, times[event.index]);
          if (!part) continue;
          partOf.set(event.index, parts.length);
          replace(parts.length, part);
        } else if (event.type === 'content_block_delta') {
          const index = partOf.get(event.index);
          const part = index === undefined ? undefined : parts[index];
          const text = deltaText(event.delta);
          if (index === undefined || text === undefined || !part || !('text' in part)) continue;
          parts[index] = { ...part, text: part.text + text };
          handle.emit({ type: 'delta', index, text });
        } else if (event.type === 'content_block_stop') {
          completed.add(event.index);
          const block = stream.currentMessage?.content[event.index];
          const index = partOf.get(event.index);
          const time = times[event.index];
          // A tool call shows its whole input once Claude wrote it, and ends with its result.
          const call = block?.type === 'tool_use' || block?.type === 'server_tool_use';
          if (!call && time) time.endedAt = Date.now();
          const part =
            block && partOfBlock(block, call ? outputs[block.id] : undefined, true, time);
          if (part && index !== undefined) replace(index, part);
        }
      }
      return await stream.finalMessage();
    } catch (error) {
      streaming.partial = keptBlocks(stream.currentMessage, completed, times);
      throw error;
    } finally {
      // The files made so far are kept, whatever happened.
      await Promise.all(streaming.keeping);
    }
  }

  /**
   * What the entity tools need for one answer, when the conversation has them and the person
   * asks from a session: a wait shows its tool as waiting until it ends.
   */
  function entityToolsFor(
    job: Job,
    parts: AssistantPart[],
    handle: TurnHandle,
  ): EntityToolsOptions | undefined {
    const { session, granted = [] } = job.asker;
    if (!session || !hasEntityTools(job.conversation)) return undefined;
    const show = (toolUseId: string, update: (part: ToolPart) => ToolPart) => {
      const index = parts.findIndex((part) => part.kind === 'tool' && part.id === toolUseId);
      const part = parts[index];
      if (part?.kind !== 'tool') return;
      parts[index] = update(part);
      handle.emit({ type: 'part', index, part: parts[index] as AssistantPart });
    };
    return {
      gateway: entities,
      session,
      granted,
      page: job.person.content.page,
      askByDefault: !letsClaudeConfirm(job.conversation),
      files: { give: (file, signal) => giveEntityFile(job, file, signal) },
      async wait(toolUseId, request, timeoutMs) {
        try {
          return await handle.wait(request, timeoutMs, (wait) =>
            show(toolUseId, (part) => ({ ...part, status: 'waiting', wait })),
          );
        } finally {
          show(toolUseId, ({ wait: _wait, ...part }) => ({ ...part, status: 'running' }));
        }
      },
    };
  }

  /**
   * Keeps a file Claude read from an entity with the conversation (it goes with it), and gives
   * it to Claude's Files API: as text when it is one, UTF-8.
   */
  async function giveEntityFile(
    job: Job,
    file: { name: string; contentType: string; content: Uint8Array },
    signal: AbortSignal,
  ) {
    const kept = await files.keep({
      ...file,
      name: files.freeName(job.conversation.id, file.name),
      accountId: job.asker.accountId,
      conversationId: job.conversation.id,
      claudeFileId: null,
    });
    const listed = attachmentModeOf(kept);
    const mode = listed === 'text' && asText(file.content) === undefined ? 'file' : listed;
    const claudeFileId = await anthropic.upload(
      job.apiKey,
      {
        name: kept.name,
        contentType: mode === 'text' ? 'text/plain' : kept.contentType,
        content: file.content,
      },
      signal,
    );
    files.setClaudeFileId(kept.id, claudeFileId);
    return { name: kept.name, contentType: kept.contentType, size: kept.size, mode, claudeFileId };
  }

  /** Runs the calls of Artemis's tools of a step in order; stopped, the rest are answered as never run. */
  async function runTools(
    calls: readonly ToolUseBlock[],
    tools: ToolRunner,
    parts: AssistantPart[],
    handle: TurnHandle,
    step: AnswerStep,
  ): Promise<void> {
    for (const call of calls) {
      const outcome = await untilAborted(
        tools.run(call.name, call.input, handle.signal, call.id),
        handle.signal,
      );
      const result: ToolResultBlockParam = {
        type: 'tool_result',
        tool_use_id: call.id,
        content: outcome.content,
        ...(outcome.isError ? { is_error: true } : {}),
      };
      step.results.push(result);
      if (outcome.uploads?.length) step.uploads = [...(step.uploads ?? []), ...outcome.uploads];
      step.outputs[call.id] = outcome.output;
      const time = step.times[step.blocks.indexOf(call)];
      if (time) time.endedAt = Date.now();
      const index = parts.findIndex((part) => part.kind === 'tool' && part.id === call.id);
      const part = partOfBlock(call, outcome.output, true, time);
      if (index >= 0 && part) {
        parts[index] = part;
        handle.emit({ type: 'part', index, part });
      }
    }
  }

  /** Writes the answer, saving each step as it ends. Never rejects: failures end the answer. */
  async function write(job: Job, handle: TurnHandle): Promise<void> {
    const { conversation, answer } = job;
    const content: AnswerContent = { steps: [] };
    const save = (status: AnswerRecord['status'], error: string | null) =>
      messages.updateAnswer(answer.id, { status, error, content });
    const naming = job.names ? nameConversation(job, handle.emit) : Promise.resolve();
    const parts: AssistantPart[] = [];
    let end: AnswerEnd = { status: 'complete', error: null };
    let streaming: Streaming | undefined;
    let running: AnswerStep | undefined;
    let container = conversations.find(conversation.id)?.containerId ?? null;
    let loaded = skills.usable(conversation.skills);

    const projectRecord = conversation.projectId
      ? projects.find(conversation.projectId)
      : undefined;
    const project: JobProject | undefined = projectRecord && {
      record: projectRecord,
      files: projects.filesOf(projectRecord.id),
    };

    try {
      if (!job.person.content.context) {
        await untilAborted(prepare(job, project, handle.signal), handle.signal);
      }
      // The version answered, read again: the person's message has its context now.
      const path = createMessageTree(messages.listByConversation(conversation.id)).pathTo(
        job.person.id,
      );
      const tools = createToolRunner({
        memory,
        files,
        projects,
        settings,
        openai,
        project: project && { id: project.record.id, name: project.record.name },
        temporary: conversation.temporary !== null,
        accountId: conversation.accountId,
        conversationId: conversation.id,
        entities: entityToolsFor(job, parts, handle),
      });

      end = { status: 'failed', error: 'The answer took too many steps: ask again to go on.' };
      for (let count = 0; count < MAX_REQUESTS_PER_ANSWER; count++) {
        streaming = { times: [], outputs: {}, keeping: [], partial: { blocks: [], times: [] } };
        let message: ClaudeMessage;
        try {
          message = await request(
            job,
            container,
            loaded,
            path,
            content.steps,
            parts,
            handle,
            streaming,
          );
        } catch (error) {
          if (loaded.length > 0 && skillsRefused(error)) {
            // Claude can't load its skills (another workspace's key): it goes on without them.
            logger.warn(
              { err: error, conversationId: conversation.id },
              'Claude refused the skills of a conversation: it goes on without them.',
            );
            loaded = [];
            conversations.update(conversation.id, { skills: [] });
          } else if (container && containerRefused(error)) {
            // Its container expired: a new one comes with the request again.
            container = null;
            conversations.update(conversation.id, { containerId: null });
          } else {
            throw error;
          }
          count--;
          continue;
        }
        const { times, outputs } = streaming;
        content.promptTokens = promptTokensOf(message.usage);
        if (message.container && message.container.id !== container) {
          container = message.container.id;
          conversations.update(conversation.id, { containerId: container });
        }
        const calls = message.content.filter(
          (block): block is ToolUseBlock => block.type === 'tool_use',
        );
        if (
          message.stop_reason === 'max_tokens' ||
          message.stop_reason === 'model_context_window_exceeded'
        ) {
          const step = interruptedStep(
            answerable(timedBlocks(message.content, times, (block) => block.type !== 'tool_use')),
            { outputs },
          );
          if (step) content.steps.push(step);
          end = {
            status: 'failed',
            error:
              message.stop_reason === 'max_tokens'
                ? 'The answer grew too long and was cut.'
                : 'This conversation is too long for the model: start a new one.',
          };
          break;
        }
        const step: AnswerStep = { blocks: message.content, results: [], outputs, times };
        if (message.stop_reason === 'refusal') {
          content.steps.push(step);
          end = { status: 'failed', error: 'Claude declined to answer this.' };
          break;
        }
        if (message.stop_reason === 'pause_turn') {
          // Claude's own tools ran long: the next request takes up where this one paused.
          content.steps.push(step);
          save('running', null);
          continue;
        }
        if (message.stop_reason !== 'tool_use' || calls.length === 0) {
          content.steps.push(step);
          end = { status: 'complete', error: null };
          break;
        }
        running = step;
        await runTools(calls, tools, parts, handle, running);
        content.steps.push(running);
        running = undefined;
        save('running', null);
      }
    } catch (error) {
      const step = running
        ? interruptedStep(running, running)
        : streaming && interruptedStep(streaming.partial, { outputs: streaming.outputs });
      if (step) content.steps.push(step);
      if (handle.signal.aborted || error instanceof APIUserAbortError) {
        end = { status: 'stopped', error: null };
      } else if (error instanceof APIError) {
        logger.warn({ err: error, conversationId: conversation.id }, 'Claude refused a request.');
        end = { status: 'failed', error: claudeError(error) };
      } else {
        logger.error({ err: error, conversationId: conversation.id }, 'An answer failed.');
        end = { status: 'failed', error: 'Artemis failed to write the answer.' };
      }
    }

    try {
      save(end.status, end.error);
      conversations.update(conversation.id, { updatedAt: new Date() });
    } catch (error) {
      logger.error(
        { err: error, conversationId: conversation.id },
        'An answer could not be saved.',
      );
    }
    await naming.catch((error: unknown) => {
      logger.warn(
        { err: error, conversationId: conversation.id },
        'The conversation was not named.',
      );
    });
    handle.emit({ type: 'end', ...end });
  }

  return {
    /**
     * Saves the message (or the answer to write again) and starts the answer in the
     * background. Without `conversationId`, a new conversation starts with the message.
     */
    async start(
      asker: Asker,
      conversationId: string | undefined,
      input: TurnInput,
    ): Promise<TurnStarted> {
      const apiKey = settings.get('anthropic').key;
      let record: ConversationRecord | undefined;
      if (conversationId !== undefined) {
        record = conversations.find(conversationId);
        if (!record || record.accountId !== asker.accountId) throw conversationNotFound();
        if (turns.isRunning(record.id)) throw turnRunning();
      } else if (input.kind !== 'message' || input.parentId !== null) {
        throw new HTTPException(400, { message: 'A conversation starts with a first message.' });
      }

      // Read before anything is saved: an entity out of reach refuses the message.
      const attachedEntities = input.kind === 'message' ? await readAttached(asker, input) : [];
      if (record && turns.isRunning(record.id)) throw turnRunning();
      const { conversation, person, answer } = await saveMessages(
        asker,
        record,
        input,
        attachedEntities,
      );
      const now = new Date();
      conversations.update(conversation.id, {
        activeLeafId: answer.id,
        effort: answer.effort,
        updatedAt: now,
        // A temporary conversation someone writes in is shown.
        ...(conversation.temporary && { keptAliveAt: now }),
      });
      const job: Job = {
        apiKey,
        conversation,
        person,
        answer,
        names: conversation.title === null && person.parentId === null,
        asker,
        page:
          input.kind === 'message' && conversation.temporary !== 'unpersonalized'
            ? input.page
            : undefined,
      };
      turns.start(
        { conversationId: conversation.id, messageId: answer.id, accountId: asker.accountId },
        (handle) => write(job, handle),
      );
      return { conversationId: conversation.id, messageId: answer.id };
    },
  };
}

export type TurnService = ReturnType<typeof createTurnService>;

type ToolPart = Extract<AssistantPart, { kind: 'tool' }>;

/** Whether the conversation started with the tools reaching the person's entities. */
function hasEntityTools(conversation: ConversationRecord): boolean {
  return conversation.tools.some((tool) => 'name' in tool && tool.name === TOOL_NAMES.findEntities);
}

/**
 * Whether the conversation started with change tools taking `confirm`: Claude asks the person
 * when it judges it worth it. Older ones were told every change is confirmed: they still are.
 */
function letsClaudeConfirm(conversation: ConversationRecord): boolean {
  return conversation.tools.some(
    (tool) =>
      'name' in tool &&
      tool.name === TOOL_NAMES.updateEntity &&
      'input_schema' in tool &&
      Object.hasOwn(tool.input_schema.properties ?? {}, 'confirm'),
  );
}

/** Whether the conversation started with `page_action`: older ones are told no page actions. */
function hasPageActions(conversation: ConversationRecord): boolean {
  return conversation.tools.some((tool) => 'name' in tool && tool.name === TOOL_NAMES.pageAction);
}

/** A refusal of the core, as the person sending the message is told it. */
function unreachable(error: unknown, what: string): HTTPException {
  if (!(error instanceof EntityCallError)) throw error;
  if (error.status === 401) return new HTTPException(401, { message: 'Sign in to continue.' });
  return new HTTPException(422, { message: `${what}: ${error.message}` });
}
