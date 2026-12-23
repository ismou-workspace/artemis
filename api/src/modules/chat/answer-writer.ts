import type { ToolResultBlockParam, ToolUseBlock } from '@anthropic-ai/sdk/resources/messages';
import {
  type ReasoningLevel,
  TOOL_NAMES,
  type ToolResult,
} from '@ismou-workspace/artemis-contracts';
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
import type { ReasoningRouter } from '../models/reasoning-router';
import type { OpenAiGateway } from '../openai/openai.gateway';
import type { Sandbox, SandboxService } from '../sandbox/sandbox.service';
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
import { type CopyToComputer, createComputerFiles } from './computer-files';
import { type CompactedHistory, historyFor } from './conversation-history';
import type { ConversationNaming } from './conversation-naming';
import type { ConversationSetup, SetupOf } from './conversation-setup';
import type { EntityToolsOptions } from './entity-tool-runner';
import type { LocalMessageFile } from './file-content';
import type { MemoryAccess } from './memory-tools';
import { serverToolOutcome } from './server-tool-results';
import { sharedPathsOf, shareFiles } from './shared-files';
import { fullContextOf } from './system-context';
import { createToolRunner, type ToolRunner } from './tool-runner';
import type { Job } from './turn-job';
import { needsPreparation, type TurnPreparation } from './turn-preparation';
import type { TurnHandle } from './turn-registry';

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
 * verbatim), its system prompt and tools, and the compacted history before that message, when there is one.
 */
interface View {
  path: readonly MessageRecord[];
  system: string;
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
      id: steer.id ?? steer.at,
      text: steer.text,
      fileIds: steer.fileIds,
      entities: steer.entities.map(entityOf),
      at: steer.at,
    };
    parts.push(part);
    handle.emit({ type: 'part', index: parts.length - 1, part });
  }
}

/**
 * A call of the provider's own tool ended as its result came: kept as the time it ended, in the
 * request streaming or in the step that made it (the provider paused while the tool ran).
 */
function endCall(
  id: string,
  blocks: AnswerStep['blocks'] | undefined,
  times: AnswerStep['times'],
  steps: readonly AnswerStep[],
): void {
  for (const step of [{ blocks: blocks ?? [], times }, ...steps]) {
    const time = step.times[step.blocks.findIndex((block) => 'id' in block && block.id === id)];
    if (!time) continue;
    time.endedAt = Date.now();
    return;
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
  setupOf: SetupOf;
  sandbox: Pick<SandboxService, 'of'>;

  web: Pick<WebService, 'search' | 'read'>;
  memory: MemoryAccess;
  skills: Pick<SkillService, 'forget'>;
  openai: Pick<OpenAiGateway, 'drawImage'>;
  melious: Pick<MeliousGateway, 'executeTool'>;
  engine: LanguageEngine;
  reasoning: Pick<ReasoningRouter, 'choose'>;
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
  setupOf,
  sandbox,
  web,
  memory,
  skills,
  openai,
  melious,
  engine,
  reasoning,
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
  function viewOf(setup: ConversationSetup, state: CompactionState): View {
    const { system, tools } = setup;
    const first = state.path[state.keptFrom];
    if (!state.active || !first) {
      return { path: state.path, system, tools };
    }
    return {
      path: state.path.slice(state.keptFrom),
      system,
      tools: [...tools, ...compactionTools()],
      compacted: {
        firstKept: first.id,
        context: compactedContextOf(state),
        prefix: compaction.memoryBlockOf(state),
      },
      scope: compaction.scopeOf(state),
    };
  }

  /** The system context of the first message kept verbatim, written again in full. */
  function compactedContextOf({ path, keptFrom }: CompactionState): string {
    const persons = path
      .slice(0, keptFrom + 1)
      .flatMap((message) => (message.author === 'person' ? [message] : []));
    const context = persons.at(-1)?.content.context ?? '';
    return fullContextOf(
      context,
      persons.reverse().flatMap((message) => message.content.sent ?? []),
    );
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
    copyToComputer: CopyToComputer | undefined,
    level: ReasoningLevel | undefined,
  ): Promise<AnswerMessage> {
    const { conversation } = job;
    const { path, system } = view;
    // What every message of the path carries: what was attached, what answers' tools gave, and
    // what was sent into them.
    const fileIdsOf = (of: readonly AnswerStep[]) =>
      of.flatMap((step) => [
        ...(step.fileIds ?? []),
        ...(step.steers ?? []).flatMap((steer) => steer.fileIds),
      ]);
    const conversationFileIds = new Set([
      ...path.flatMap((message) =>
        message.author === 'person'
          ? message.content.attachments.map(({ fileId }) => fileId)
          : fileIdsOf(message.content.steps),
      ),
      ...fileIdsOf(steps),
    ]);
    const localFiles = new Map<string, LocalMessageFile>();
    const conversationFiles = files.findMany([...conversationFileIds]);
    for (const file of conversationFiles) {
      localFiles.set(file.id, {
        name: file.name,
        contentType: file.contentType,
        content: await files.content(file),
      });
    }
    const computer = copyToComputer && {
      files: await copyToComputer(
        [...localFiles].map(([id, file]) => ({ id, ...file })),
        handle.signal,
      ),
    };
    const history = historyFor(path, steps, localFiles, { compacted: view.compacted, computer });
    const size =
      estimateTokens(system) +
      estimateTokens(JSON.stringify(view.tools)) +
      estimateMessagesTokens(history);
    if (size > HARD_CEILING_TOKENS) throw new ContextLimitError(TOO_LONG);
    const stream = engine.stream(
      conversation.model,
      { system, tools: view.tools, messages: history, reasoning: level },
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
            endCall(answered.toolUseId, stream.currentMessage?.content, times, steps);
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
          else if (time) time.writtenAt = Date.now();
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
  ): EntityToolsOptions {
    const { session, granted } = job.asker;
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
      // It ran once the calls before it had: that wait is theirs.
      const time = step.times[step.blocks.indexOf(call)];
      if (time?.writtenAt !== undefined) time.queuedMs = Date.now() - time.writtenAt;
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
        const sandboxed = settings.capabilities().sandbox;
        // One handle for the whole answer: the computer is acquired once.
        const computer = sandboxed ? sandbox.of(conversation.accountId) : undefined;
        // What the first request needs is got at once, none waiting for another: the setup, the
        // message's context, and the level of reasoning.
        const setupReady = setupOf(conversation);
        const prepare = async () => {
          if (!needsPreparation(job.person.content, sandboxed)) return;
          const startedAt = new Date().toISOString();
          await preparation.prepare(job, setupReady, computer, handle.signal);
          content.preparation = {
            computer: sandboxed,
            startedAt,
            endedAt: new Date().toISOString(),
          };
          handle.emit({ type: 'preparation', preparation: content.preparation });
        };
        // Left to the decision model, the level is chosen once, from the message answered.
        const chooseReasoning = async () => {
          const choice = await reasoning.choose(
            conversation.model,
            job.person.content.text,
            handle.signal,
          );
          if (choice) {
            content.effortChoice = choice;
            handle.emit({ type: 'effort', choice });
          }
          return choice;
        };
        const [setup, , choice] = await untilAborted(
          Promise.all([setupReady, prepare(), chooseReasoning()]),
          handle.signal,
        );
        end = { status: 'failed', error: 'The answer took too many steps: ask again to go on.' };
        // The view is read once, as the turn starts: a chunk written meanwhile never changes the
        // context of this turn's later requests. The next turn sees it.
        const view = viewOf(setup, compaction.stateOf(conversation.id, job.person.id));
        // One tool runner per answer: its state (confirmations given for the answer) lasts across
        // its requests.
        const copy = computer && createComputerFiles(computer);
        const tools = createToolRunner({
          sandbox: computer,
          memory,
          // A skill it writes is told to the next messages.
          onSkillsWritten: () => skills.forget(conversation.accountId),
          web,
          files,
          settings,
          openai,
          melious,
          meliousApiKey: job.meliousApiKey,
          tools: setup.tools,
          accountId: conversation.accountId,
          conversationId: conversation.id,
          entities: entityToolsFor(job, computer, parts, handle),
          compaction: () => view.scope,
        });
        const level = choice?.level ?? undefined;
        for (let count = 0; count < MAX_REQUESTS_PER_ANSWER; count++) {
          streaming = { times: [], outputs: {}, partial: { blocks: [], times: [] } };
          const message = await request(
            job,
            view,
            content.steps,
            parts,
            handle,
            streaming,
            copy,
            level,
          );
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
            const meanwhile = handle.drainSteers();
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
          const meanwhile = handle.drainSteers();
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
      const unwritten = handle.closeSteers();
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
