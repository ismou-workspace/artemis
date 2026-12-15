import type { AgentRepository } from '../agents/agent.repository';
import type {
  ConversationRecord,
  ConversationRepository,
} from '../conversations/conversation.repository';
import type { MessageRepository, PersonMessageRecord } from '../conversations/message.repository';
import type { Attachment, PersonContent } from '../conversations/message-content';
import { createMessageTree } from '../conversations/message-tree';
import { EntityCallError, type EntityGateway } from '../entities/entity.gateway';
import type { ConversationFileService } from '../files/conversation-file.service';
import type { MemoryService } from '../memory/memory.service';
import type { PreferencesService } from '../preferences/preferences.service';
import { type EntityTypeEntry, entityTypeEntries, pageEntry } from './entity-context';
import { asText, attachmentModeOf, type LocalMessageFile } from './file-content';
import { agentIdentity, artemisIdentity, type Identity } from './identity';
import { newSecret, systemContextFor } from './system-context';
import { hasEntityTools, hasPageActions, type Job } from './turn-job';

/** A file read from Artemis storage. */
interface GivenFile extends LocalMessageFile {
  size: number;
}

export interface TurnPreparationOptions {
  messages: Pick<MessageRepository, 'updatePerson' | 'listByConversation'>;
  conversations: Pick<ConversationRepository, 'update'>;
  agents: Pick<AgentRepository, 'find'>;
  preferences: Pick<PreferencesService, 'get'>;
  files: Pick<ConversationFileService, 'findMany' | 'content' | 'keep' | 'freeName'>;
  memory: Pick<MemoryService, 'current'>;
  entities: EntityGateway;
}

/** The person's messages before this one on its path, the nearest first. */
function earlierPersons(
  messages: TurnPreparationOptions['messages'],
  conversation: ConversationRecord,
  person: PersonMessageRecord,
): PersonMessageRecord[] {
  const path = createMessageTree(messages.listByConversation(conversation.id)).pathTo(person.id);
  return path
    .slice(0, -1)
    .flatMap((message) => (message.author === 'person' ? [message] : []))
    .reverse();
}

/**
 * Prepares Artemis-owned attachment references and conversation context once. File bytes stay in
 * Artemis storage and are read into supported Melious message content when a request is made.
 */
export function createTurnPreparation({
  messages,
  conversations,
  agents,
  preferences,
  files,
  memory,
  entities,
}: TurnPreparationOptions) {
  /** Who Melious speaks as in the conversation: Artemis, or the agent it holds. */
  function identityOf(conversation: ConversationRecord): Identity {
    if (conversation.agentId === null) {
      return artemisIdentity(preferences.get(conversation.accountId).instructions);
    }
    const agent = agents.find(conversation.accountId, conversation.agentId);
    if (!agent) throw new Error(`The agent of conversation ${conversation.id} is not found.`);
    return agentIdentity(agent);
  }

  /**
   * The entity types the person reaches, as the conversation has them: `undefined` without entity
   * tools, `'unavailable'` when the core does not answer.
   */
  async function entityTypesOf(job: Job): Promise<EntityTypeEntry[] | 'unavailable' | undefined> {
    if (!hasEntityTools(job.conversation)) return undefined;
    const { session, granted } = job.asker;
    return Promise.all([entities.types(session), entities.providers(session)])
      .then(([types, providers]) => entityTypeEntries(types, providers, granted))
      .catch((error: unknown): 'unavailable' => {
        if (!(error instanceof EntityCallError)) throw error;
        return 'unavailable';
      });
  }

  return {
    /**
     * Writes the file descriptors and context once. Attachments remain in Artemis's own storage.
     */
    async prepare(job: Job, _signal: AbortSignal): Promise<PersonContent> {
      const { person, conversation } = job;
      const found = new Map(
        files
          .findMany(person.content.attachments.map((attachment) => attachment.fileId))
          .map((file) => [file.id, file]),
      );
      const entries: { attachment: Attachment; file: GivenFile }[] = [];
      for (const attachment of person.content.attachments) {
        const file = found.get(attachment.fileId);
        if (!file) continue;
        const content = await files.content(file);
        const mode =
          attachment.mode === 'text' && asText(content) === undefined ? 'file' : attachment.mode;
        entries.push({
          attachment: { ...attachment, mode },
          file: { ...file, content },
        });
      }

      // Legacy conversations have no secret yet: the first message after the change gives one.
      const secret = conversation.secret ?? newSecret();
      if (!conversation.secret) conversations.update(conversation.id, { secret });

      const earlier = earlierPersons(messages, conversation, person);
      const { context, sent } = systemContextFor({
        secret,
        now: new Date(),
        user: {
          name: job.asker.name,
          email: job.asker.email,
          administrator: job.asker.administrator,
        },
        identity: identityOf(conversation),
        memory: memory.current(conversation.accountId),
        entityTypes: await entityTypesOf(job),
        page: job.page && pageEntry(job.page, hasPageActions(conversation)),
        previous: {
          sent: earlier[0]?.content.sent,
          memoryText: earlier
            .map((message) => message.content.sent?.memory?.text)
            .find((text) => text !== undefined),
        },
      });
      const content: PersonContent = {
        ...person.content,
        attachments: entries.map((entry) => entry.attachment),
        context,
        sent,
      };
      messages.updatePerson(person.id, content);
      return content;
    },

    /**
     * The system context of a message written now, in full: every block, none as a diff of an
     * earlier one. It is what the first message sent after a compaction is given, since the
     * messages its diffs refer to are no longer sent. Nothing is stored.
     */
    async fullContextOf(job: Job): Promise<string> {
      const { conversation } = job;
      const { context } = systemContextFor({
        secret: conversation.secret ?? newSecret(),
        now: new Date(),
        user: {
          name: job.asker.name,
          email: job.asker.email,
          administrator: job.asker.administrator,
        },
        identity: identityOf(conversation),
        memory: memory.current(conversation.accountId),
        entityTypes: await entityTypesOf(job),
        page: undefined,
        previous: { sent: undefined, memoryText: undefined },
      });
      return context;
    },
    /**
     * Keeps an entity file in the conversation's local storage for later model turns.
     */
    async giveEntityFile(job: Job, file: Omit<GivenFile, 'size'>, _signal: AbortSignal) {
      const kept = await files.keep({
        ...file,
        name: files.freeName(job.conversation.id, file.name),
        accountId: job.asker.accountId,
        conversationId: job.conversation.id,
      });
      return {
        name: kept.name,
        contentType: kept.contentType,
        size: kept.size,
        mode: attachmentModeOf(kept),
        fileId: kept.id,
        content: file.content,
      };
    },
  };
}

export type TurnPreparation = ReturnType<typeof createTurnPreparation>;
