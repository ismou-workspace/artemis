import type { Logger } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import type { ConversationRepository } from '../conversations/conversation.repository';
import { conversationNotFound, turnRunning } from '../conversations/conversation.service';
import type { MessageRepository } from '../conversations/message.repository';
import { createMessageTree } from '../conversations/message-tree';
import { answerMetadata } from '../conversations/ui-messages';
import type { EntityGateway } from '../entities/entity.gateway';
import type { ConversationFileService } from '../files/conversation-file.service';
import type { MemoryService } from '../memory/memory.service';
import type { OpenAiGateway } from '../openai/openai.gateway';
import type { PreferencesService } from '../preferences/preferences.service';
import type { ProjectService } from '../projects/project.service';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import type { SkillService } from '../skills/skill.service';
import type { MeliousGateway } from '../melious/melious.gateway';
import { createAnswerWriter } from './answer-writer';
import type { MeliousClient } from './melious.client';
import { createConversationNaming } from './conversation-naming';
import type { Asker, Job } from './turn-job';
import { createTurnMessages, type TurnInput } from './turn-messages';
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
  files: Pick<
    ConversationFileService,
    | 'attachable'
    | 'link'
    | 'findMany'
    | 'content'
    | 'keep'
    | 'findByName'
    | 'freeName'
  >;
  preferences: Pick<PreferencesService, 'get'>;
  settings: Pick<ServiceSettingsService, 'get' | 'find' | 'capabilities'>;
  memory: Pick<MemoryService, 'enabledFor' | 'run' | 'atStart'>;
  skills: Pick<SkillService, 'forConversation' | 'usable'>;
  openai: Pick<OpenAiGateway, 'drawImage'>;
  projects: Pick<ProjectService, 'getOwned' | 'find' | 'filesOf' | 'content' | 'save'>;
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
  const { conversations, messages, settings, turns } = options;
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

  return {
    /**
     * Saves the message (or the answer to write again) and starts the answer in the
     * background. A first message to a conversation unknown yet starts it, under the id its
     * client chose.
     */
    async start(asker: Asker, conversationId: string, input: TurnInput): Promise<FollowableTurn> {
      const apiKey = settings.get('melious').key;
      let record = conversations.find(conversationId);
      if (record) {
        if (record.accountId !== asker.accountId) throw conversationNotFound();
        if (turns.isRunning(record.id)) throw turnRunning();
        record = await turnMessages.migrateLegacyConversation(record, asker, apiKey);
      } else if (input.kind !== 'message' || input.parentId !== null) {
        throw conversationNotFound();
      } else if (!NewConversationIdSchema.safeParse(conversationId).success) {
        throw new HTTPException(400, { message: 'A new conversation is named by a UUID.' });
      }

      // Read before anything is saved: an entity out of reach refuses the message.
      const attachedEntities = await turnMessages.readAttached(asker, input);
      if (record && turns.isRunning(record.id)) throw turnRunning();
      const { conversation, person, answer } = await turnMessages.save(
        asker,
        conversationId,
        record,
        input,
        attachedEntities,
        apiKey,
      );
      const now = new Date();
      conversations.update(conversation.id, {
        activeLeafId: answer.id,
        effort: answer.effort,
        updatedAt: now,
        // A temporary conversation someone writes in is shown.
        ...(conversation.temporary && { keptAliveAt: now }),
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
        page:
          input.kind === 'message' && conversation.temporary !== 'unpersonalized'
            ? input.page
            : undefined,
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
