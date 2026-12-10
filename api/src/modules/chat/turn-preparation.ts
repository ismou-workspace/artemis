import type { MessageRepository } from '../conversations/message.repository';
import type {
  Attachment,
  GivenProjectFile,
  PersonContent,
} from '../conversations/message-content';
import { EntityCallError, type EntityGateway } from '../entities/entity.gateway';
import type { ConversationFileService } from '../files/conversation-file.service';
import type { MemoryService } from '../memory/memory.service';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import { asText, attachmentModeOf } from './conversation-history';
import {
  ENTITY_TYPES_UNAVAILABLE,
  entitiesBlock,
  entityTypesBlock,
  pageBlock,
} from './entity-context';
import { turnContext } from './turn-context';
import { hasEntityTools, hasPageActions, type Job, type JobProject } from './turn-job';

/** A file read from Artemis storage. */
interface GivenFile {
  name: string;
  contentType: string;
  size: number;
  content: Uint8Array;
}

export interface TurnPreparationOptions {
  messages: Pick<MessageRepository, 'updatePerson'>;
  files: Pick<
    ConversationFileService,
    'findMany' | 'content' | 'keep' | 'freeName'
  >;
  settings: Pick<ServiceSettingsService, 'capabilities'>;
  memory: Pick<MemoryService, 'enabledFor' | 'atStart'>;
  entities: EntityGateway;
}

/**
 * Prepares Artemis-owned attachment references and conversation context once. File bytes stay in
 * Artemis storage and are read into supported Melious message content when a request is made.
 */
export function createTurnPreparation({
  messages,
  files,
  settings,
  memory,
  entities,
}: TurnPreparationOptions) {
  return {
    /**
     * Writes the file descriptors and context once. Attachments remain in Artemis's own storage.
     */
    async prepare(
      job: Job,
      project: JobProject | undefined,
      _signal: AbortSignal,
    ): Promise<PersonContent> {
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

      const projectFiles: GivenProjectFile[] =
        project?.files.map((file) => ({ name: file.name, projectFileId: file.id })) ?? [];

      // A temporary conversation not personalized knows nothing of the person's memory.
      const personal = conversation.temporary !== 'unpersonalized';
      const remembers = personal && memory.enabledFor(conversation.accountId);
      const blocks: string[] = [];
      const { session, granted } = job.asker;
      if (personal && hasEntityTools(conversation)) {
        const [types, providers] = await Promise.all([
          entities.types(session),
          entities.providers(session),
        ]).catch((error: unknown) => {
          if (!(error instanceof EntityCallError)) throw error;
          return [undefined, undefined];
        });
        blocks.push(
          types && providers
            ? entityTypesBlock(types, providers, granted)
            : ENTITY_TYPES_UNAVAILABLE,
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
    },

    /**
     * Keeps an entity file in the conversation's local storage for later model turns.
     */
    async giveEntityFile(
      job: Job,
      file: Omit<GivenFile, 'size'>,
      _signal: AbortSignal,
    ) {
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
