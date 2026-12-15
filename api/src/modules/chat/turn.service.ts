import type { Logger } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import type { AgentRepository } from '../agents/agent.repository';
import type { CompactionService } from '../compaction/compaction.service';
import type { ConversationRepository } from '../conversations/conversation.repository';
import { conversationNotFound, turnRunning } from '../conversations/conversation.service';
import type { MessageRepository } from '../conversations/message.repository';
import { createMessageTree } from '../conversations/message-tree';
import { answerMetadata } from '../conversations/ui-messages';
import type { EntityGateway } from '../entities/entity.gateway';
import type { ConversationFileService } from '../files/conversation-file.service';
import type { MeliousGateway } from '../melious/melious.gateway';
import type { MemoryService } from '../memory/memory.service';
import type { OpenAiGateway } from '../openai/openai.gateway';
import type { PreferencesService } from '../preferences/preferences.service';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import type { SkillService } from '../skills/skill.service';
import { createAnswerWriter } from './answer-writer';
import { createConversationNaming } from './conversation-naming';
import type { MeliousClient } from './melious.client';
import type { Asker, Job } from './turn-job';
import { createTurnMessages, type TurnInput, type TurnTarget } from './turn-messages';
import { createTurnPreparation } from './turn-preparation';
import type { FollowableTurn, TurnRegistry } from './turn-registry';

export type { Asker } from './turn-job';

/** What answers stopped by the server restarting are left with. */
export const INTERRUPTED_ANSWER_ERROR = 'Artemis stopped while writing this answer.';

/** The id a client gives a conversation it starts. */
const NewConversationIdSchema = z.uuid();

export interface TurnServiceOptions {
  conversations: ConversationRepository;
  messages: MessageRepository;
  compaction: CompactionService;
  agents: Pick<AgentRepository, 'find' | 'findByConversation'>;
  files: Pick<
    ConversationFileService,
    | 'attachable'
    | 'link'
    | 'findMany'
    | 'content'
    | 'keep'
    | 'findByName'
    | 'freeName'
    | 'deleteByIds'
  >;
  preferences: Pick<PreferencesService, 'get'>;
  settings: Pick<ServiceSettingsService, 'get' | 'find' | 'capabilities'>;
  memory: Pick<MemoryService, 'current' | 'run'>;
  skills: Pick<SkillService, 'forConversation' | 'usable'>;
  openai: Pick<OpenAiGateway, 'drawImage'>;
  melious: MeliousClient;
  meliousGateway: Pick<MeliousGateway, 'tools' | 'executeTool'>;
  turns: TurnRegistry;
  /** The core's entities, for the person asking. */
  entities: EntityGateway;
  logger: Logger;
}

/**
 * Answers: a message people send (or edit), or an answer written again. The messages are saved
 * at once (`createTurnMessages`) and the answer written in the background (`createAnswerWriter`),
 * its message prepared for Melious first (`createTurnPreparation`); clients follow it through the
 * turn registry.
 */
export function createTurnService(options: TurnServiceOptions) {
  const { conversations, messages, agents, turns, settings } = options;
  const turnMessages = createTurnMessages({ ...options, melious: options.meliousGateway });
  const preparation = createTurnPreparation(options);
  const naming = createConversationNaming({ ...options, melious: options.melious });
  const writer = createAnswerWriter({
    ...options,
    meliousClient: options.melious,
    melious: options.meliousGateway,
    preparation,
    naming,
  });

  /**
   * Where a turn's messages go: the conversation the id names when it exists (the account's
   * own). Unknown, a first message starts it under that id: an agent's conversation when the id
   * is one of an agent of the account, an Artemis conversation otherwise. Another account's
   * agent's conversation is not found.
   */
  function targetOf(asker: Asker, conversationId: string, input: TurnInput): TurnTarget {
    const record = conversations.find(conversationId);
    if (record) {
      if (record.accountId !== asker.accountId) throw conversationNotFound();
      return { conversationId, agentId: record.agentId, record };
    }
    if (input.kind !== 'message' || input.parentId !== null) throw conversationNotFound();
    if (!NewConversationIdSchema.safeParse(conversationId).success) {
      throw new HTTPException(400, { message: 'A new conversation is named by a UUID.' });
    }
    const agent = agents.findByConversation(conversationId);
    if (agent && agent.accountId !== asker.accountId) throw conversationNotFound();
    return { conversationId, agentId: agent?.id ?? null, record: undefined };
  }

  return {
    /**
     * Saves the message (or the answer to write again) and starts the answer in the
     * background. A first message to a conversation unknown yet starts it, under the id its
     * client chose.
     */
    async start(asker: Asker, conversationId: string, input: TurnInput): Promise<FollowableTurn> {
      const apiKey = settings.get('melious').key;
      const target = targetOf(asker, conversationId, input);
      const { record } = target;
      if (record && turns.isRunning(record.id)) throw turnRunning();

      // Read before anything is saved: an entity out of reach refuses the message.
      const attachedEntities = await turnMessages.readAttached(asker, input);
      if (record && turns.isRunning(record.id)) throw turnRunning();
      const { conversation, person, answer } = await turnMessages.save(
        asker,
        target,
        input,
        attachedEntities,
        apiKey,
      );
      const now = new Date();
      conversations.update(conversation.id, {
        activeLeafId: answer.id,
        updatedAt: now,
      });
      const tree = createMessageTree(messages.listByConversation(conversation.id));
      messages.markVisited(
        tree.pathTo(answer.id).map((message) => message.id),
        now,
      );
      const job: Job = {
        apiKey,
        conversation,
        person,
        answer,
        names: conversation.title === null && person.parentId === null,
        asker,
        page: input.kind === 'message' ? input.page : undefined,
      };
      const identity = {
        conversationId: conversation.id,
        messageId: answer.id,
        accountId: asker.accountId,
        metadata: answerMetadata(answer, { versionIds: tree.versionIdsOf(answer) }),
      };
      return turns.start(identity, (handle) => writer.write(job, handle));
    },
  };
}

export type TurnService = ReturnType<typeof createTurnService>;
