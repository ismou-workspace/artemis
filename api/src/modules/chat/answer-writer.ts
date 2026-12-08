import { APIError, APIUserAbortError } from '@anthropic-ai/sdk';
import type {
  Message as ClaudeMessage,
  ContentBlock,
  SkillParams,
  ToolResultBlockParam,
  ToolUseBlock,
} from '@anthropic-ai/sdk/resources/messages';
import type { ConversationFile, ToolResult } from '@ismou-workspace/artemis-contracts';
import type { Logger } from '@ismou-workspace/server-kit';
import { type AssistantPart, partOfBlock } from '../conversations/answer-parts';
import type { ConversationRepository } from '../conversations/conversation.repository';
import type {
  AnswerRecord,
  MessageRecord,
  MessageRepository,
} from '../conversations/message.repository';
import type { AnswerContent, AnswerStep, BlockTime } from '../conversations/message-content';
import { createMessageTree } from '../conversations/message-tree';
import type { EntityGateway } from '../entities/entity.gateway';
import type { ConversationFileService } from '../files/conversation-file.service';
import type { MemoryService } from '../memory/memory.service';
import type { OpenAiGateway } from '../openai/openai.gateway';
import type { ProjectService } from '../projects/project.service';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import type { SkillService } from '../skills/skill.service';
import {
  answerable,
  claudeError,
  containerRefused,
  deltaText,
  interruptedStep,
  keptBlocks,
  promptTokensOf,
  skillsRefused,
  type TimedBlocks,
  timedBlocks,
  untilAborted,
} from './answer-blocks';
import type { AnthropicClient } from './anthropic.client';
import { historyFor } from './conversation-history';
import type { ConversationNaming } from './conversation-naming';
import type { EntityToolsOptions } from './entity-tool-runner';
import { NO_RESULT, serverToolOutcome } from './server-tool-results';
import { createToolRunner, type ToolRunner } from './tool-runner';
import { hasEntityTools, type Job, type JobProject, letsClaudeConfirm } from './turn-job';
import type { TurnPreparation } from './turn-preparation';
import type { TurnHandle } from './turn-registry';

/**
 * The most requests one answer takes: Claude calling Artemis's tools again and again, or
 * pausing its own, stops there.
 */
export const MAX_REQUESTS_PER_ANSWER = 40;

type AnswerEnd = { status: 'complete' | 'stopped' | 'failed'; error: string | null };

type ToolPart = Extract<AssistantPart, { kind: 'tool' }>;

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

export interface AnswerWriterOptions {
  conversations: Pick<ConversationRepository, 'find' | 'update'>;
  messages: Pick<MessageRepository, 'listByConversation' | 'updateAnswer'>;
  files: Pick<ConversationFileService, 'keep' | 'content' | 'findByName' | 'freeName'>;
  settings: Pick<ServiceSettingsService, 'get' | 'find' | 'capabilities'>;
  memory: Pick<MemoryService, 'enabledFor' | 'run'>;
  skills: Pick<SkillService, 'usable'>;
  openai: Pick<OpenAiGateway, 'drawImage'>;
  projects: Pick<ProjectService, 'find' | 'filesOf' | 'content' | 'save'>;
  anthropic: AnthropicClient;
  entities: EntityGateway;
  preparation: TurnPreparation;
  naming: ConversationNaming;
  logger: Logger;
}

/**
 * Writes an answer in the background, request after request while Claude calls Artemis's tools
 * (or pauses its own), every step saved as it ends, every part told to the turn's followers as
 * it is written.
 */
export function createAnswerWriter({
  conversations,
  messages,
  files,
  settings,
  memory,
  skills,
  openai,
  projects,
  anthropic,
  entities,
  preparation,
  naming,
  logger,
}: AnswerWriterOptions) {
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
      askByDefault: !letsClaudeConfirm(job.conversation),
      files: { give: (file, signal) => preparation.giveEntityFile(job, file, signal) },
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

  return {
    /** Writes the answer, saving each step as it ends. Never rejects: failures end the answer. */
    async write(job: Job, handle: TurnHandle): Promise<void> {
      const { conversation, answer } = job;
      const content: AnswerContent = { steps: [] };
      const save = (status: AnswerRecord['status'], error: string | null) =>
        messages.updateAnswer(answer.id, { status, error, content });
      const named = job.names ? naming.name(job, handle.emit) : Promise.resolve();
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
          await untilAborted(preparation.prepare(job, project, handle.signal), handle.signal);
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
