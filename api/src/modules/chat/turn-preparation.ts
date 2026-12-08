import type { MessageRepository } from '../conversations/message.repository';
import type {
  Attachment,
  AttachmentMode,
  GivenProjectFile,
  PersonContent,
} from '../conversations/message-content';
import { createMessageTree } from '../conversations/message-tree';
import { EntityCallError, type EntityGateway } from '../entities/entity.gateway';
import type { ConversationFileRecord } from '../files/conversation-file.repository';
import type { ConversationFileService } from '../files/conversation-file.service';
import type { MemoryService } from '../memory/memory.service';
import type { ProjectService } from '../projects/project.service';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import type { AnthropicClient } from './anthropic.client';
import { asText, attachmentModeOf } from './conversation-history';
import {
  ENTITY_TYPES_UNAVAILABLE,
  entitiesBlock,
  entityTypesBlock,
  pageBlock,
} from './entity-context';
import { turnContext } from './turn-context';
import { hasEntityTools, hasPageActions, type Job, type JobProject } from './turn-job';

/** A file to give Claude's Files API. */
interface GivenFile {
  name: string;
  contentType: string;
  content: Uint8Array;
}

/** How Claude is given a file: as listed, but as text only when it is UTF-8. */
function givenMode(listed: AttachmentMode, content: Uint8Array): AttachmentMode {
  return listed === 'text' && asText(content) === undefined ? 'file' : listed;
}

export interface TurnPreparationOptions {
  messages: Pick<MessageRepository, 'listByConversation' | 'updatePerson'>;
  files: Pick<
    ConversationFileService,
    'findMany' | 'content' | 'keep' | 'setClaudeFileId' | 'freeName'
  >;
  projects: Pick<ProjectService, 'content' | 'setClaudeFileId'>;
  settings: Pick<ServiceSettingsService, 'capabilities'>;
  memory: Pick<MemoryService, 'enabledFor' | 'atStart'>;
  anthropic: Pick<AnthropicClient, 'upload'>;
  entities: EntityGateway;
}

/**
 * What Claude is given with a person's message, once, as its answer starts: its files (and the
 * project's new ones) in Claude's Files API, and its context, written then and given word for
 * word from then on. Files Claude reads from entities later go the same way.
 */
export function createTurnPreparation({
  messages,
  files,
  projects,
  settings,
  memory,
  anthropic,
  entities,
}: TurnPreparationOptions) {
  /** Gives a file to Claude's Files API: a text one as plain text. Returns its id there. */
  function giveToClaude(
    apiKey: string,
    file: GivenFile,
    mode: AttachmentMode,
    signal?: AbortSignal,
  ): Promise<string> {
    return anthropic.upload(
      apiKey,
      {
        name: file.name,
        contentType: mode === 'text' ? 'text/plain' : file.contentType,
        content: file.content,
      },
      signal,
    );
  }

  return {
    /**
     * Gives Claude the person's message's files, and writes its context, once. Each attachment
     * goes to Claude's Files API (a text file that isn't UTF-8 only to its container), and the
     * project's files new or changed since the conversation's earlier messages.
     */
    async prepare(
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
        const mode = givenMode(attachment.mode, content);
        let claudeFileId = file.claudeFileId;
        if (!claudeFileId) {
          claudeFileId = await giveToClaude(apiKey, { ...file, content }, mode, signal);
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
            claudeFileId = await giveToClaude(apiKey, { ...file, content }, 'file', signal);
            projects.setClaudeFileId(file.id, claudeFileId);
          }
          if (!earlier.has(claudeFileId)) projectFiles.push({ name: file.name, claudeFileId });
        }
      }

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
     * Keeps a file Claude read from an entity with the conversation (it goes with it), and gives
     * it to Claude's Files API: as text when it is one, UTF-8.
     */
    async giveEntityFile(job: Job, file: GivenFile, signal: AbortSignal) {
      const kept = await files.keep({
        ...file,
        name: files.freeName(job.conversation.id, file.name),
        accountId: job.asker.accountId,
        conversationId: job.conversation.id,
        claudeFileId: null,
      });
      const mode = givenMode(attachmentModeOf(kept), file.content);
      const claudeFileId = await giveToClaude(
        job.apiKey,
        { name: kept.name, contentType: kept.contentType, content: file.content },
        mode,
        signal,
      );
      files.setClaudeFileId(kept.id, claudeFileId);
      return {
        name: kept.name,
        contentType: kept.contentType,
        size: kept.size,
        mode,
        claudeFileId,
      };
    },
  };
}

export type TurnPreparation = ReturnType<typeof createTurnPreparation>;
