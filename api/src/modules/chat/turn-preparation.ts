import type { ConversationRecord } from '../conversations/conversation.repository';
import type { MessageRepository, PersonMessageRecord } from '../conversations/message.repository';
import type { Attachment, PersonContent } from '../conversations/message-content';
import { createMessageTree } from '../conversations/message-tree';
import { EntityCallError, type EntityGateway } from '../entities/entity.gateway';
import type { ConversationFileService } from '../files/conversation-file.service';
import type { MemoryService } from '../memory/memory.service';
import type { Sandbox } from '../sandbox/sandbox.service';
import type { SkillService } from '../skills/skill.service';
import type { ConversationSetup } from './conversation-setup';
import { type EntityTypeEntry, entityTypeEntries, pageEntry } from './entity-context';
import { asText, attachmentModeOf, type LocalMessageFile } from './file-content';
import { type ComputerState, systemContextFor } from './system-context';
import type { Job } from './turn-job';

/** A file read from Artemis storage. */
interface GivenFile extends LocalMessageFile {
  size: number;
}

export interface TurnPreparationOptions {
  messages: Pick<MessageRepository, 'updatePerson' | 'listByConversation'>;
  files: Pick<ConversationFileService, 'findMany' | 'content' | 'keep' | 'freeName'>;
  memory: Pick<MemoryService, 'current'>;
  skills: Pick<SkillService, 'current'>;
  entities: EntityGateway;
}

/**
 * Whether a message's context is still to be written: it has none yet, or it was written with a
 * computer and there is none now, or the other way round (an answer written again).
 */
export function needsPreparation(content: PersonContent, sandbox: boolean): boolean {
  if (!content.context) return true;
  const written = content.sent?.computer;
  return written !== undefined && written !== sandbox;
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
 * Artemis storage, and reach each request from there (and the person's computer).
 */
export function createTurnPreparation({
  messages,
  files,
  memory,
  skills,
  entities,
}: TurnPreparationOptions) {
  /** What the person's computer holds now. */
  async function computerOf(computer: Sandbox, signal: AbortSignal): Promise<ComputerState> {
    const [held, known] = await Promise.all([
      memory.current(computer, signal),
      skills.current(computer, signal),
    ]);
    return { memory: held, skills: known };
  }

  /**
   * The entity types the person reaches: `'unavailable'` when the core does not answer.
   */
  async function entityTypesOf(job: Job): Promise<EntityTypeEntry[] | 'unavailable'> {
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
     * Writes the file descriptors and context once. The computer and the core are read at once,
     * while the conversation's setup is still being made.
     */
    async prepare(
      job: Job,
      setup: Promise<Pick<ConversationSetup, 'secret'>>,
      computer: Sandbox | undefined,
      signal: AbortSignal,
    ): Promise<PersonContent> {
      const { person, conversation } = job;
      // The computer, the core and the setup don't wait for each other.
      const read = Promise.all([
        computer && computerOf(computer, signal),
        entityTypesOf(job),
        setup,
      ]);
      // Awaited below, once the attachments are: its failure is heard there.
      read.catch(() => undefined);
      const found = new Map(
        files
          .findMany(person.content.attachments.map((attachment) => attachment.fileId))
          .map((file) => [file.id, file]),
      );
      const attachments: Attachment[] = [];
      for (const attachment of person.content.attachments) {
        const file = found.get(attachment.fileId);
        if (!file) continue;
        const readable =
          attachment.mode !== 'text' || asText(await files.content(file)) !== undefined;
        attachments.push({ ...attachment, mode: readable ? attachment.mode : 'file' });
      }

      const earlier = earlierPersons(messages, conversation, person);
      const [held, entityTypes, { secret }] = await read;
      const { context, sent } = systemContextFor({
        secret,
        now: new Date(),
        user: {
          name: job.asker.name,
          email: job.asker.email,
          administrator: job.asker.administrator,
        },
        computer: held,
        entityTypes,
        page: job.page && pageEntry(job.page),
        previous: {
          sent: earlier.find((message) => message.content.sent)?.content.sent,
          profileText: earlier
            .map((message) => message.content.sent?.profile?.text)
            .find((text) => text !== undefined),
        },
      });
      const content: PersonContent = { ...person.content, attachments, context, sent };
      messages.updatePerson(person.id, content);
      return content;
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
