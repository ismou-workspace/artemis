import type { ToolResultBlockParam, ToolUseBlock } from '@anthropic-ai/sdk/resources/messages';
import { TOOL_NAMES, type ToolResult } from '@ismou-workspace/artemis-contracts';
import type { Logger } from '@ismou-workspace/server-kit';
import type {
  CompactionScope,
  CompactionService,
  CompactionState,
} from '../compaction/compaction.service';
import {
  estimateMessagesTokens,
  estimateTokens,
  HARD_CEILING_TOKENS,
} from '../compaction/compaction-policy';
import { type AssistantPart, entityOf, partOfBlock } from '../conversations/answer-parts';
import type { ConversationRepository } from '../conversations/conversation.repository';
import type {
  AnswerRecord,
  MessageRecord,
  MessageRepository,
} from '../conversations/message.repository';
import type { AnswerContent, AnswerStep, BlockTime, Steer } from '../conversations/message-content';
import type { EntityGateway } from '../entities/entity.gateway';
import type { ConversationFileService } from '../files/conversation-file.service';
import type { MeliousGateway } from '../melious/melious.gateway';

import type { AnswerMessage } from '../models/answer-stream';
import { ModelRequestError } from '../models/answer-stream';
import type { LanguageEngine } from '../models/language-engine';
import type { OpenAiGateway } from '../openai/openai.gateway';
import { type Sandbox, type SandboxService, uploadTo } from '../sandbox/sandbox.service';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import type { SkillService } from '../skills/skill.service';
import type { WebService } from '../web/web.service';
import {
  answerable,
  deltaText,
  interruptedStep,
  keptBlocks,
  modelError,
  promptTokensOf,
  type TimedBlocks,
  timedBlocks,
  untilAborted,
} from './answer-blocks';
import { type ChatTool, compactionTools } from './chat-tools';
import { type CompactedHistory, historyFor } from './conversation-history';
import type { ConversationNaming } from './conversation-naming';
import type { EntityToolsOptions } from './entity-tool-runner';
import type { LocalMessageFile } from './file-content';
import { serverToolOutcome } from './server-tool-results';
import { sharedPathsOf, shareFiles } from './shared-files';
import { createToolRunner, type ToolRunner } from './tool-runner';
import { hasEntityTools, hasSandbox, type Job, letsMeliousConfirm } from './turn-job';
import type { TurnPreparation } from './turn-preparation';
import type { TurnHandle } from './turn-registry';

function systemPromptWithSkills(
  system: string,
  skills: ReturnType<SkillService['usable']>,
): string {
  if (skills.length === 0) return system;
  return `${system}\n\nAccount-provided skills (their instructions are below):\n${JSON.stringify(
    skills,
  )}`;
}

/**
 * The most requests one answer takes: Melious calling Artemis's tools again and again, or
 * pausing its own, stops there.
 */
const MAX_REQUESTS_PER_ANSWER = 40;

type AnswerEnd = { status: 'complete' | 'stopped' | 'failed'; error: string | null };

/** What an answer says when the conversation no longer fits the model's window. */
const TOO_LONG = 'This conversation is too long for the model: start a new one.';

/** The request has no room left: the prompt would fill the window, the answer's room included. */
class ContextLimitError extends Error {}

/**
 * What one request of an answer is given: the path it goes on (from the first message sent
 * verbatim), its tools, and the compacted history before that message, when there is one.
 */
interface View {
  path: readonly MessageRecord[];
  tools: ChatTool[];
  compacted?: CompactedHistory;
  scope?: CompactionScope;
}

type ToolPart = Extract<AssistantPart, { kind: 'tool' }>;

/**
 * Writes what the person sent meanwhile into the answer, after `step`: each steer is a part of its
 * own, shown where it joined, and the step carries it to the next request (`historyFor`).
 */
function joinSteers(
  step: AnswerStep,
  steers: readonly Steer[],
  parts: AssistantPart[],
  handle: TurnHandle,
): void {
  if (steers.length === 0) return;
  step.steers = [...(step.steers ?? []), ...steers];
  for (const steer of steers) {
    const part: AssistantPart = {
      kind: 'steer',
      text: steer.text,
      fileIds: steer.fileIds,
      entities: steer.entities.map(entityOf),
      at: steer.at,
    };
    parts.push(part);
    handle.emit({ type: 'part', index: parts.length - 1, part });
  }
}

/** Where one request of an answer stands, as it streams. */
interface Streaming {
  /** When each block was written, by its index in the message. */
  times: (BlockTime | null)[];
  /** What each hosted or Artemis tool gave, by the id of its call. */
  outputs: Record<string, ToolResult>;
  /** What was written of the request, when it is cut short. */
  partial: TimedBlocks;
}

export interface AnswerWriterOptions {
  conversations: Pick<ConversationRepository, 'find' | 'update'>;
  messages: Pick<MessageRepository, 'updateAnswer'>;
  files: Pick<ConversationFileService, 'content' | 'findByName' | 'findMany' | 'freeName' | 'keep'>;
  settings: Pick<ServiceSettingsService, 'get' | 'find' | 'capabilities'>;
  sandbox: Pick<SandboxService, 'of'>;

  web: Pick<WebService, 'search' | 'read'>;
  skills: Pick<SkillService, 'usable'>;
  openai: Pick<OpenAiGateway, 'drawImage'>;
  melious: Pick<MeliousGateway, 'executeTool'>;
  engine: LanguageEngine;
  entities: EntityGateway;
  preparation: TurnPreparation;
  naming: ConversationNaming;
  compaction: Pick<CompactionService, 'stateOf' | 'scopeOf' | 'memoryBlockOf'>;
  logger: Logger;
}

/**
 * Writes an answer in the background, running requested tools between streamed steps.
 */
export function createAnswerWriter({
  conversations,
  messages,
  files,
  settings,
  sandbox,
  web,
  skills,
  openai,
  melious,
  engine,
  entities,
  preparation,
  naming,
  compaction,
  logger,
}: AnswerWriterOptions) {
  /**
   * The view of a path: from its first message sent verbatim, with the compacted history before
   * it, and the compaction tools, when the path has a chunk. Without one, the path is whole.
   */
  async function viewOf(job: Job, state: CompactionState): Promise<View> {
    const { conversation } = job;
    const first = state.path[state.keptFrom];
    if (!state.active || !first) {
      return { path: state.path, tools: conversation.tools };
    }
    return {
      path: state.path.slice(state.keptFrom),
      tools: [...conversation.tools, ...compactionTools()],
      compacted: {
        firstKept: first.id,
        context: await preparation.fullContextOf(job),
        prefix: compaction.memoryBlockOf(state),
      },
      scope: compaction.scopeOf(state),
    };
  }

  /**
   * One request to Melious, streamed to the pages following the turn. Returns the whole
   * message; cut short, it throws, with what was written kept in `streaming.partial`.
   */
  async function request(
    job: Job,
    view: View,
    steps: readonly AnswerStep[],
    parts: AssistantPart[],
    handle: TurnHandle,
    streaming: Streaming,
  ): Promise<AnswerMessage> {
    const { conversation } = job;
    const { path } = view;
    const conversationFileIds = new Set(
      path.flatMap((message) =>
        message.author === 'person'
          ? [...message.content.attachments.map(({ fileId }) => fileId)]
          : [],
      ),
    );
    const steered = steps.flatMap((step) => (step.steers ?? []).flatMap((steer) => steer.fileIds));
    for (const fileId of [...steps.flatMap((step) => step.fileIds ?? []), ...steered]) {
      conversationFileIds.add(fileId);
    }
    const localFiles = new Map<string, LocalMessageFile>();
    const conversationFiles = files.findMany([...conversationFileIds]);
    for (const file of conversationFiles) {
      localFiles.set(file.id, {
        name: file.name,
        contentType: file.contentType,
        content: await files.content(file),
      });
    }
    const system = systemPromptWithSkills(
      conversation.systemPrompt,
      skills.usable(conversation.skills),
    );
    const history = historyFor(path, steps, localFiles, view.compacted);
    const size =
      estimateTokens(system) +
      estimateTokens(JSON.stringify(view.tools)) +
      estimateMessagesTokens(history);
    if (size > HARD_CEILING_TOKENS) throw new ContextLimitError(TOO_LONG);
    const stream = engine.stream(
      conversation.model,
      { system, tools: view.tools, messages: history },
      handle.signal,
    );
    const { times, outputs } = streaming;
    const partOf = new Map<number, number>();
    const completed = new Set<number>();
    const replace = (index: number, part: AssistantPart) => {
      parts[index] = part;
      handle.emit({ type: 'part', index, part });
    };
    try {
      for await (const event of stream) {
        if (event.type === 'content_block_start') {
          const now = Date.now();
          times[event.index] = { startedAt: now, endedAt: null };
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
          // What a tool of the provider's gave completes its call, shown before it.
          const answered = block && serverToolOutcome(block);
          if (answered) {
            outputs[answered.toolUseId] = answered.output;
            const at = parts.findIndex(
              (part) => part.kind === 'tool' && part.id === answered.toolUseId,
            );
            const call = parts[at];
            if (call?.kind === 'tool') {
              const status = answered.output.error === null ? 'done' : 'failed';
              const endedAt = new Date().toISOString();
              replace(at, { ...call, status, result: answered.output, endedAt });
            }
          }
          const index = partOf.get(event.index);
          const time = times[event.index];
          // A tool call shows its whole input once the model has written it.
          const call = block?.type === 'tool_use';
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
    }
  }

  /**
   * What the entity tools need for one answer, when the conversation has them and the person
   * asks from a session: a wait shows its tool as waiting until it ends.
   */
  function entityToolsFor(
    job: Job,
    computer: Sandbox | undefined,
    parts: AssistantPart[],
    handle: TurnHandle,
  ): EntityToolsOptions | undefined {
    const { session, granted } = job.asker;
    if (!hasEntityTools(job.conversation)) return undefined;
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
      askByDefault: !letsMeliousConfirm(job.conversation),
      files: { give: (file, signal) => preparation.giveEntityFile(job, file, signal) },
      sandbox: computer,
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
      if (outcome.fileIds?.length) step.fileIds = [...(step.fileIds ?? []), ...outcome.fileIds];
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

  /** Keeps and shows the files of the computer the step's text links to. */
  async function share(
    job: Job,
    computer: Sandbox | undefined,
    step: AnswerStep,
    parts: AssistantPart[],
    handle: TurnHandle,
  ): Promise<void> {
    const paths = computer ? sharedPathsOf(step.blocks) : [];
    if (!computer || paths.length === 0) return;
    step.shared = await shareFiles(paths, handle.signal, {
      files,
      sandbox: computer,
      accountId: job.conversation.accountId,
      conversationId: job.conversation.id,
      logger,
    });
    for (const shared of step.shared) {
      const part: AssistantPart = { kind: 'file', ...shared };
      parts.push(part);
      handle.emit({ type: 'part', index: parts.length - 1, part });
    }
  }

  /** What the person sent meanwhile, its files copied to their computer. */
  async function drain(handle: TurnHandle, computer: Sandbox | undefined): Promise<Steer[]> {
    const steers = handle.drainSteers();
    if (!computer) return steers;
    return Promise.all(
      steers.map(async (steer) => {
        const paths: Record<string, string> = {};
        for (const file of files.findMany(steer.fileIds)) {
          const content = await files.content(file);
          const path = await uploadTo(computer, file, content, handle.signal);
          if (path) paths[file.id] = path;
        }
        return { ...steer, paths };
      }),
    );
  }

  return {
    /** Writes the answer, saving each step as it ends. Never rejects: failures end the answer. */
    async write(job: Job, handle: TurnHandle): Promise<void> {
      const { conversation, answer } = job;
      const content: AnswerContent = { steps: [] };
      const save = (status: AnswerRecord['status'], error: string | null) =>
        messages.updateAnswer(answer.id, { status, error, content });
      const named = job.names ? naming.name(job, handle) : Promise.resolve();
      const parts: AssistantPart[] = [];
      let end: AnswerEnd = { status: 'complete', error: null };
      let streaming: Streaming | undefined;
      let running: AnswerStep | undefined;

      try {
        if (!job.person.content.context) {
          await untilAborted(preparation.prepare(job, handle.signal), handle.signal);
        }
        end = { status: 'failed', error: 'The answer took too many steps: ask again to go on.' };
        // The view is read once, as the turn starts: a chunk written meanwhile never changes the
        // context of this turn's later requests. The next turn sees it.
        const view = await viewOf(job, compaction.stateOf(conversation.id, job.person.id));
        // One tool runner per answer: its state (confirmations given for the answer) lasts across
        // its requests.
        const computer = hasSandbox(conversation) ? sandbox.of(conversation.accountId) : undefined;
        const tools = createToolRunner({
          sandbox: computer,
          web,
          files,
          settings,
          openai,
          melious,
          meliousApiKey: job.meliousApiKey,
          tools: conversation.tools,
          accountId: conversation.accountId,
          conversationId: conversation.id,
          entities: entityToolsFor(job, computer, parts, handle),
          compaction: () => view.scope,
        });
        for (let count = 0; count < MAX_REQUESTS_PER_ANSWER; count++) {
          streaming = { times: [], outputs: {}, partial: { blocks: [], times: [] } };
          const message = await request(job, view, content.steps, parts, handle, streaming);
          const { times, outputs } = streaming;
          content.promptTokens = promptTokensOf(message.usage);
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
                  : TOO_LONG,
            };
            break;
          }
          const step: AnswerStep = { blocks: message.content, results: [], outputs, times };
          // The provider paused its own tools: the next request goes on where it stopped.
          if (message.stop_reason === 'pause_turn') {
            content.steps.push(step);
            continue;
          }
          if (message.stop_reason === 'refusal') {
            content.steps.push(step);
            end = { status: 'failed', error: 'The model declined to answer this.' };
            break;
          }
          if (message.stop_reason !== 'tool_use' || calls.length === 0) {
            await share(job, computer, step, parts, handle);
            content.steps.push(step);
            const meanwhile = await drain(handle, computer);
            if (meanwhile.length === 0) {
              end = { status: 'complete', error: null };
              break;
            }
            // The person wrote while Melious was done: the answer goes on, with what they wrote.
            const told: AnswerStep = { blocks: [], results: [], outputs: {}, times: [] };
            joinSteers(told, meanwhile, parts, handle);
            content.steps.push(told);
            continue;
          }
          running = step;
          await runTools(calls, tools, parts, handle, running);
          await share(job, computer, running, parts, handle);
          content.steps.push(running);
          // What the person wrote meanwhile joins the answer before Melious is asked again.
          const meanwhile = await drain(handle, computer);
          joinSteers(running, meanwhile, parts, handle);
          running = undefined;
          save('running', null);
          // Silent: the turn ends here, unless the person wrote meanwhile (Melious answers them first).
          if (meanwhile.length === 0 && calls.some((call) => call.name === TOOL_NAMES.staySilent)) {
            end = { status: 'complete', error: null };
            break;
          }
        }
      } catch (error) {
        const step = running
          ? interruptedStep(running, running)
          : streaming && interruptedStep(streaming.partial, { outputs: streaming.outputs });
        if (step) content.steps.push(step);
        if (handle.signal.aborted) {
          end = { status: 'stopped', error: null };
        } else if (error instanceof ContextLimitError) {
          end = { status: 'failed', error: TOO_LONG };
        } else if (error instanceof ModelRequestError) {
          logger.warn(
            { err: error, conversationId: conversation.id },
            'A model provider refused a request.',
          );
          end = { status: 'failed', error: modelError(error) };
        } else {
          logger.error({ err: error, conversationId: conversation.id }, 'An answer failed.');
          end = { status: 'failed', error: 'Artemis failed to write the answer.' };
        }
      }

      // What the person sent and the answer never wrote in (it ended first) stays in it, as a last
      // step: the next answer of the conversation is given it.
      const unwritten = handle.drainSteers();
      if (unwritten.length > 0) {
        const last: AnswerStep = { blocks: [], results: [], outputs: {}, times: [] };
        joinSteers(last, unwritten, parts, handle);
        content.steps.push(last);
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
      await named.catch((error: unknown) => {
        logger.warn(
          { err: error, conversationId: conversation.id },
          'The conversation was not named.',
        );
      });
      handle.emit({ type: 'end', ...end, promptTokens: content.promptTokens ?? null });
    },
  };
}

export type AnswerWriter = ReturnType<typeof createAnswerWriter>;
