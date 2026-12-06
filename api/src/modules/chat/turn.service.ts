import { APIError, APIUserAbortError } from '@anthropic-ai/sdk';
import type {
  Message as ClaudeMessage,
  ContentBlock,
  MessageParam,
  ToolResultBlockParam,
  ToolUseBlock,
} from '@anthropic-ai/sdk/resources/messages';
import type {
  AssistantPart,
  EffortLevel,
  TurnInputSchema,
  TurnStarted,
} from '@ismou-workspace/artemis-contracts';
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
  PersonContent,
} from '../conversations/message-content';
import { createMessageTree } from '../conversations/message-tree';
import type { EffortService } from '../effort/effort.service';
import type { ConversationFileRecord } from '../files/conversation-file.repository';
import type { ConversationFileService } from '../files/conversation-file.service';
import type { MemoryService } from '../memory/memory.service';
import type { PreferencesService } from '../preferences/preferences.service';
import type { ProjectRecord } from '../projects/project.repository';
import type { ProjectService } from '../projects/project.service';
import type { ProjectFileRecord } from '../projects/project-file.repository';
import { SANDBOX_PROJECT_FOLDER } from '../sandbox/e2b-sandbox.client';
import type { SandboxService } from '../sandbox/sandbox.service';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import type { ExaClient } from '../web-search/exa.client';
import { type AnthropicClient, CHAT_MODEL } from './anthropic.client';
import { chatToolDefinitions } from './chat-tools';
import {
  asText,
  attachmentModeOf,
  givenFileIds,
  historyFor,
  type LoadedAttachment,
  sandboxPathFor,
} from './conversation-history';
import { createSandboxSession, type SandboxUpload } from './sandbox-session';
import { systemPromptFor } from './system-prompt';
import { createToolRunner, type ToolRunner } from './tool-runner';
import { turnContext } from './turn-context';
import type { TurnHandle, TurnRegistry } from './turn-registry';

/** The most requests one answer takes: Claude calling tools again and again stops there. */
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

/** The blocks worth keeping of a request cut short: whole ones, and the text written so far. */
function keptBlocks(
  message: ClaudeMessage | undefined,
  completed: ReadonlySet<number>,
  times: readonly (BlockTime | null)[],
): TimedBlocks {
  return withoutTrailingReasoning(
    timedBlocks(message?.content ?? [], times, (block, index) =>
      block.type === 'text' ? block.text !== '' : completed.has(index),
    ),
  );
}

/** Reasoning that led to nothing (the answer stopped right after it) is left out. */
function withoutTrailingReasoning({ blocks, times }: TimedBlocks): TimedBlocks {
  let end = blocks.length;
  while (end > 0 && ['thinking', 'redacted_thinking'].includes(blocks[end - 1]?.type ?? '')) end--;
  return { blocks: blocks.slice(0, end), times: times.slice(0, end) };
}

/** The step of a request cut short, its tool calls answered as never run. */
function interruptedStep(
  { blocks, times }: TimedBlocks,
  done: Partial<AnswerStep> = {},
): AnswerStep | undefined {
  if (blocks.length === 0) return undefined;
  const results = [...(done.results ?? [])];
  const outputs = { ...done.outputs };
  for (const block of blocks) {
    if (block.type !== 'tool_use' || outputs[block.id]) continue;
    results.push({
      type: 'tool_result',
      tool_use_id: block.id,
      content: STOPPED_TOOL_ERROR,
      is_error: true,
    });
    outputs[block.id] = {
      output: null,
      exitCode: null,
      sources: [],
      file: null,
      error: STOPPED_TOOL_ERROR,
    };
  }
  return { blocks, results, outputs, times };
}

/** The text a delta adds to the part it belongs to, if it is text (or reasoning). */
function deltaText(delta: { type: string; text?: string; thinking?: string }): string | undefined {
  if (delta.type === 'text_delta') return delta.text;
  if (delta.type === 'thinking_delta') return delta.thinking;
  return undefined;
}

/** The files of a version people attached, with where they go in the sandbox. */
function uploadsOf(
  path: readonly MessageRecord[],
  found: ReadonlyMap<string, ConversationFileRecord>,
  contentOf: (file: ConversationFileRecord) => Promise<Uint8Array>,
): SandboxUpload[] {
  return path.flatMap((message) =>
    message.author === 'person'
      ? message.content.attachments.flatMap((attachment) => {
          const file = found.get(attachment.fileId);
          return file && attachment.sandboxPath
            ? [{ path: attachment.sandboxPath, content: () => contentOf(file) }]
            : [];
        })
      : [],
  );
}

/** A conversation's project, with its files as they are now. */
interface JobProject {
  record: ProjectRecord;
  files: ProjectFileRecord[];
}

/** The messages of the answer so far, after the conversation's history. */
function stepMessages(steps: readonly AnswerStep[]): MessageParam[] {
  return steps.flatMap((step): MessageParam[] => [
    { role: 'assistant', content: step.blocks },
    ...(step.results.length > 0 ? [{ role: 'user' as const, content: step.results }] : []),
  ]);
}

export interface TurnServiceOptions {
  conversations: ConversationRepository;
  messages: MessageRepository;
  files: Pick<ConversationFileService, 'attachable' | 'link' | 'findMany' | 'content' | 'share'>;
  preferences: Pick<PreferencesService, 'get'>;
  settings: Pick<ServiceSettingsService, 'find' | 'get' | 'capabilities'>;
  memory: Pick<MemoryService, 'recall' | 'enabledFor' | 'search' | 'ask' | 'activate' | 'answered'>;
  projects: Pick<ProjectService, 'getOwned' | 'find' | 'filesOf' | 'content' | 'save'>;
  effort: Pick<EffortService, 'levelFor'>;
  sandboxes: Pick<SandboxService, 'open' | 'available'>;
  anthropic: AnthropicClient;
  exa: ExaClient;
  turns: TurnRegistry;
  logger: Logger;
}

/**
 * Answers: a message people send (or edit), or an answer written again. The messages are saved
 * at once and the answer is written in the background, request after request while Claude calls
 * its tools, every step saved as it ends; pages follow it through the turn registry.
 */
export function createTurnService({
  conversations,
  messages,
  files,
  preferences,
  settings,
  memory,
  projects,
  effort,
  sandboxes,
  anthropic,
  exa,
  turns,
  logger,
}: TurnServiceOptions) {
  /** Where the account's files go in the sandbox: free names among those already there. */
  function sandboxPaths(
    all: readonly MessageRecord[],
    attached: readonly ConversationFileRecord[],
  ) {
    const taken = new Set(
      all.flatMap((message) =>
        message.author === 'person'
          ? message.content.attachments.flatMap((attachment) => attachment.sandboxPath ?? [])
          : [],
      ),
    );
    return attached.map((file) => {
      const path = sandboxPathFor(file.name, taken);
      taken.add(path);
      return path;
    });
  }

  /** Checks a turn's input against the conversation, and saves its messages. */
  function saveMessages(
    asker: Asker,
    record: ConversationRecord | undefined,
    input: TurnInput,
  ): { conversation: ConversationRecord; person: PersonMessageRecord; answer: AnswerRecord } {
    const all = record ? messages.listByConversation(record.id) : [];
    const tree = createMessageTree(all);
    const asked = input.effort ?? record?.effort ?? preferences.get(asker.accountId).effort;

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
        effort: asked,
      });
      return { conversation: record, person, answer };
    }

    const parent = input.parentId === null ? undefined : tree.find(input.parentId);
    if (input.parentId !== null && parent?.author !== 'assistant') {
      throw new HTTPException(400, {
        message: 'A message follows an answer, or starts the conversation.',
      });
    }
    const attached = files.attachable(asker.accountId, record?.id ?? null, input.fileIds);
    const conversation =
      record ??
      conversations.create({
        accountId: asker.accountId,
        projectId: input.projectId ? projects.getOwned(asker.accountId, input.projectId).id : null,
        effort: asked,
        systemPrompt: systemPromptFor({
          name: asker.name,
          instructions: preferences.get(asker.accountId).instructions,
        }),
        tools: chatToolDefinitions(),
      });
    files.link(
      attached.map((file) => file.id),
      conversation.id,
    );
    const sandbox = sandboxes.available();
    const paths = sandbox ? sandboxPaths(all, attached) : [];
    const attachments: Attachment[] = attached.map((file, index) => ({
      fileId: file.id,
      mode: attachmentModeOf(file, sandbox),
      sandboxPath: paths[index] ?? null,
    }));
    const person = messages.createPerson({
      conversationId: conversation.id,
      parentId: input.parentId,
      // Its context is written as the answer starts: what memory recalls takes a moment.
      content: { text: input.text, attachments, memories: [], context: '' },
    });
    const answer = messages.createAnswer({
      conversationId: conversation.id,
      parentId: person.id,
      model: CHAT_MODEL,
      effort: asked,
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
      : files.findMany(attachments.slice(0, 1).map((attachment) => attachment.fileId))[0]?.name;
    const named = title ?? fallback;
    const current = conversations.find(job.conversation.id);
    if (!named || !current || current.title !== null) return;
    conversations.update(current.id, { title: named });
    emit({ type: 'title', title: named });
  }

  /**
   * Writes the person's message's context, once: whether each text file reads as text, what
   * memory recalls, what works now. Claude is given it word for word from then on.
   */
  async function prepare(
    job: Job,
    contentOf: (file: ConversationFileRecord) => Promise<Uint8Array>,
    project: JobProject | undefined,
  ): Promise<PersonContent> {
    const { person, conversation } = job;
    const found = new Map(
      files
        .findMany(person.content.attachments.map((attachment) => attachment.fileId))
        .map((file) => [file.id, file]),
    );
    const entries: { attachment: Attachment; file: ConversationFileRecord }[] = [];
    for (const attachment of person.content.attachments) {
      const file = found.get(attachment.fileId);
      if (!file) continue;
      let { mode } = attachment;
      if (mode === 'text' && asText(await contentOf(file)) === undefined) {
        mode = attachment.sandboxPath ? 'sandbox' : 'unreadable';
      }
      entries.push({ attachment: { ...attachment, mode }, file });
    }
    const memories = await memory.recall(conversation.accountId, person.content.text);
    const content: PersonContent = {
      ...person.content,
      attachments: entries.map((entry) => entry.attachment),
      memories,
      context: turnContext({
        now: new Date(),
        capabilities: settings.capabilities(),
        memory: memory.enabledFor(conversation.accountId),
        memories,
        attachments: entries,
        project: project && {
          name: project.record.name,
          instructions: project.record.instructions,
          files: project.files,
        },
      }),
    };
    messages.updatePerson(person.id, content);
    return content;
  }

  /**
   * One request to Claude, streamed to the pages following the turn. Returns Claude's whole
   * message; cut short, it throws, with what was written kept in `partial`. When each block
   * was written goes in `times`, by its index in the message.
   */
  async function request(
    job: Job,
    level: EffortLevel,
    history: MessageParam[],
    steps: readonly AnswerStep[],
    parts: AssistantPart[],
    handle: TurnHandle,
    times: (BlockTime | null)[],
    partial: TimedBlocks,
  ): Promise<ClaudeMessage> {
    const { conversation, answer } = job;
    const stream = anthropic.stream(
      job.apiKey,
      {
        model: answer.model,
        effort: level,
        system: conversation.systemPrompt,
        tools: conversation.tools,
        messages: [...history, ...stepMessages(steps)],
      },
      handle.signal,
    );
    const partOf = new Map<number, number>();
    const completed = new Set<number>();
    const replace = (index: number, part: AssistantPart) => {
      parts[index] = part;
      handle.emit({ type: 'part', index, part });
    };
    try {
      for await (const event of stream) {
        if (event.type === 'content_block_start') {
          times[event.index] = { startedAt: Date.now(), endedAt: null };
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
          if (block?.type !== 'tool_use' && time) time.endedAt = Date.now();
          const part = block && partOfBlock(block, undefined, true, time);
          if (part && index !== undefined) replace(index, part);
        }
      }
      return await stream.finalMessage();
    } catch (error) {
      Object.assign(partial, keptBlocks(stream.currentMessage, completed, times));
      throw error;
    }
  }

  /** Runs the tools of a step in order; stopped, the rest are answered as never run. */
  async function runTools(
    calls: readonly ToolUseBlock[],
    tools: ToolRunner,
    parts: AssistantPart[],
    handle: TurnHandle,
    step: AnswerStep,
  ): Promise<void> {
    for (const call of calls) {
      const outcome = await untilAborted(
        tools.run(call.name, call.input, handle.signal),
        handle.signal,
      );
      const result: ToolResultBlockParam = {
        type: 'tool_result',
        tool_use_id: call.id,
        content: outcome.content,
        ...(outcome.isError ? { is_error: true } : {}),
      };
      step.results.push(result);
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
    const contents = new Map<string, Promise<Uint8Array>>();
    const contentOf = (file: ConversationFileRecord) => {
      let content = contents.get(file.id);
      if (!content) {
        content = files.content(file);
        contents.set(file.id, content);
      }
      return content;
    };
    const partial: TimedBlocks = { blocks: [], times: [] };
    let running: AnswerStep | undefined;
    let tools: ToolRunner | undefined;

    const projectRecord = conversation.projectId
      ? projects.find(conversation.projectId)
      : undefined;
    const project: JobProject | undefined = projectRecord && {
      record: projectRecord,
      files: projects.filesOf(projectRecord.id),
    };

    try {
      // The level is decided while the message's context is written: Jev reads what was said.
      const deciding = effort.levelFor(
        answer.effort,
        createMessageTree(messages.listByConversation(conversation.id)).pathTo(job.person.id),
      );
      const personContent = job.person.content.context
        ? job.person.content
        : await untilAborted(prepare(job, contentOf, project), handle.signal);
      if (personContent.memories.length > 0) {
        const part: AssistantPart = {
          kind: 'memory',
          memories: personContent.memories,
          startedAt: null,
          endedAt: null,
        };
        parts.push(part);
        handle.emit({ type: 'part', index: 0, part });
      }

      // The version answered, read again: the person's message has its context now.
      const path = createMessageTree(messages.listByConversation(conversation.id)).pathTo(
        job.person.id,
      );
      const attachedIds = path.flatMap((message) =>
        message.author === 'person' ? message.content.attachments.map((file) => file.fileId) : [],
      );
      const attached = new Map(files.findMany(attachedIds).map((file) => [file.id, file]));
      const attachments = new Map<string, LoadedAttachment>();
      for (const fileId of givenFileIds(path)) {
        const file = attached.get(fileId);
        if (file) {
          const loaded = await untilAborted(contentOf(file), handle.signal);
          attachments.set(fileId, { file, content: loaded });
        }
      }
      const history = historyFor(path, attachments);
      const level = await untilAborted(deciding, handle.signal);
      messages.updateAnswer(answer.id, { effortLevel: level });
      const uploads = uploadsOf(path, attached, contentOf);
      tools = createToolRunner({
        settings,
        exa,
        files,
        memory,
        projects,
        project: project && { id: project.record.id, name: project.record.name },
        accountId: conversation.accountId,
        conversationId: conversation.id,
        sandbox: createSandboxSession({
          sandboxes,
          conversationId: conversation.id,
          accountId: conversation.accountId,
          sandboxId: conversation.sandboxId,
          uploads,
          mirror: project && {
            folder: SANDBOX_PROJECT_FOLDER,
            files: project.files.map((file) => ({
              name: file.name,
              content: () => projects.content(file),
            })),
          },
          onCreated: (sandboxId) => conversations.update(conversation.id, { sandboxId }),
        }),
      });

      end = { status: 'failed', error: 'The answer took too many steps: ask again to go on.' };
      for (let count = 0; count < MAX_REQUESTS_PER_ANSWER; count++) {
        Object.assign(partial, { blocks: [], times: [] });
        const times: (BlockTime | null)[] = [];
        const message = await request(
          job,
          level,
          history,
          content.steps,
          parts,
          handle,
          times,
          partial,
        );
        const calls = message.content.filter(
          (block): block is ToolUseBlock => block.type === 'tool_use',
        );
        if (
          message.stop_reason === 'max_tokens' ||
          message.stop_reason === 'model_context_window_exceeded'
        ) {
          const step = interruptedStep(
            withoutTrailingReasoning(
              timedBlocks(message.content, times, (block) => block.type !== 'tool_use'),
            ),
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
        if (message.stop_reason === 'refusal') {
          content.steps.push({ blocks: message.content, results: [], outputs: {}, times });
          end = { status: 'failed', error: 'Claude declined to answer this.' };
          break;
        }
        if (message.stop_reason !== 'tool_use' || calls.length === 0) {
          content.steps.push({ blocks: message.content, results: [], outputs: {}, times });
          end = { status: 'complete', error: null };
          break;
        }
        running = { blocks: message.content, results: [], outputs: {}, times };
        await runTools(calls, tools, parts, handle, running);
        content.steps.push(running);
        running = undefined;
        save('running', null);
      }
    } catch (error) {
      const step = running ? interruptedStep(running, running) : interruptedStep(partial);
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
    void memory.answered(conversation, tools?.remembers() ?? false);
  }

  return {
    /**
     * Saves the message (or the answer to write again) and starts the answer in the
     * background. Without `conversationId`, a new conversation starts with the message.
     */
    start(asker: Asker, conversationId: string | undefined, input: TurnInput): TurnStarted {
      const apiKey = settings.get('anthropic').key;
      if (!apiKey) throw new HTTPException(503, { message: 'Artemis has no Claude key yet.' });
      let record: ConversationRecord | undefined;
      if (conversationId !== undefined) {
        record = conversations.find(conversationId);
        if (!record || record.accountId !== asker.accountId) throw conversationNotFound();
        if (turns.isRunning(record.id)) throw turnRunning();
      } else if (input.kind !== 'message' || input.parentId !== null) {
        throw new HTTPException(400, { message: 'A conversation starts with a first message.' });
      }

      const { conversation, person, answer } = saveMessages(asker, record, input);
      conversations.update(conversation.id, {
        activeLeafId: answer.id,
        effort: answer.effort,
        updatedAt: new Date(),
      });
      memory.activate(asker.accountId, conversation.id);
      const job: Job = {
        apiKey,
        conversation,
        person,
        answer,
        names: conversation.title === null && person.parentId === null,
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
