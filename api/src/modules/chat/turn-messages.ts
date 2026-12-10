import {
  type Effort,
  MAX_ATTACHMENT_BYTES,
  TOOL_NAMES,
  type TurnInputSchema,
} from '@ismou-workspace/artemis-contracts';
import { type EntityTypeDefinition, entityFileOf, entityTitleOf } from '@ismou-workspace/contracts';
import { HTTPException } from 'hono/http-exception';
import type { z } from 'zod';
import type {
  ConversationRecord,
  ConversationRepository,
} from '../conversations/conversation.repository';
import type {
  AnswerRecord,
  MessageRepository,
  PersonMessageRecord,
} from '../conversations/message.repository';
import type { Attachment, EntitySnapshot } from '../conversations/message-content';
import { createMessageTree } from '../conversations/message-tree';
import { EntityCallError, type EntityGateway } from '../entities/entity.gateway';
import type { ConversationFileService } from '../files/conversation-file.service';
import type { PreferencesService } from '../preferences/preferences.service';
import type { ProjectService } from '../projects/project.service';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import type { SkillService } from '../skills/skill.service';
import type { MeliousGateway } from '../melious/melious.gateway';
import { CHAT_MODEL } from './melious.client';
import { chatTools } from './chat-tools';
import { attachmentModeOf } from './conversation-history';
import { systemPromptFor } from './system-prompt';
import { type Asker, hasPageActions } from './turn-job';

/** The longest snapshot of an attached entity's data, as JSON characters. */
export const MAX_SNAPSHOT_LENGTH = 20_000;

export type TurnInput = z.output<typeof TurnInputSchema>;

type MessageInput = Extract<TurnInput, { kind: 'message' }>;

/** An entity attached to a message, read as it is sent: its snapshot and a file's content. */
export interface ReadEntity {
  snapshot: EntitySnapshot;
  content?: { name: string; contentType: string; content: Uint8Array };
}

/** The messages of a turn, saved: the person's, and the answer to write. */
export interface SavedTurn {
  conversation: ConversationRecord;
  person: PersonMessageRecord;
  answer: AnswerRecord;
}

/** A refusal of the core, as the person sending the message is told it. */
function unreachable(error: unknown, what: string): HTTPException {
  if (!(error instanceof EntityCallError)) throw error;
  if (error.status === 401) return new HTTPException(401, { message: 'Sign in to continue.' });
  return new HTTPException(422, { message: `${what}: ${error.message}` });
}

export interface TurnMessagesOptions {
  conversations: ConversationRepository;
  messages: MessageRepository;
  files: Pick<ConversationFileService, 'attachable' | 'link' | 'keep' | 'freeName'>;
  preferences: Pick<PreferencesService, 'get'>;
  settings: Pick<ServiceSettingsService, 'capabilities'>;
  melious: Pick<MeliousGateway, 'tools'>;
  skills: Pick<SkillService, 'forConversation'>;
  projects: Pick<ProjectService, 'getOwned'>;
  /** The core's entities, for the person asking. */
  entities: EntityGateway;
}

/**
 * The messages of a turn: a new conversation (with what Melious is given in all of it), the
 * entities attached read as the message is sent, the person's message and the answer to write
 * saved.
 */
export function createTurnMessages({
  conversations,
  messages,
  files,
  preferences,
  settings,
  melious,
  skills,
  projects,
  entities,
}: TurnMessagesOptions) {
  /**
   * A new conversation, under the id its client chose, with what Melious is given in all of it:
   * its system prompt, its tools and its skills. A temporary one not personalized knows nothing
   * of the person; a temporary one is in no project.
   */
  async function startConversation(
    id: string,
    asker: Asker,
    input: MessageInput,
    effort: Effort,
    apiKey: string,
  ): Promise<ConversationRecord> {
    const preferred = preferences.get(asker.accountId);
    const temporary = input.temporary ?? null;
    const personal = temporary !== 'unpersonalized';
    const remembers = personal && preferred.memory;
    const images = settings.capabilities().imageGeneration;
    const hostedTools = await melious.tools(apiKey);
    return conversations.create({
      id,
      accountId: asker.accountId,
      projectId:
        input.projectId && !temporary
          ? projects.getOwned(asker.accountId, input.projectId).id
          : null,
      effort,
      systemPrompt: systemPromptFor({
        name: personal ? asker.name : null,
        instructions: personal ? preferred.instructions : '',
        memory: remembers,
        images,
        temporary,
        entities: personal,
      }),
      tools: chatTools({ memory: remembers, images, entities: personal }, hostedTools),
      skills: skills.forConversation(asker.accountId, personal),
      temporary,
    });
  }

  return {
    /**
     * Replaces the Anthropic server-tool configuration of a conversation created by an older
     * Artemis version, preserving its local tool capabilities and account instructions.
     */
    async migrateLegacyConversation(
      conversation: ConversationRecord,
      asker: Asker,
      apiKey: string,
    ): Promise<ConversationRecord> {
      if (!conversation.tools.some((tool) => 'type' in tool)) return conversation;
      const hadTool = (name: string) => conversation.tools.some((tool) => tool.name === name);
      const memory = hadTool(TOOL_NAMES.memory);
      const images = hadTool(TOOL_NAMES.generateImage);
      const entities = hadTool(TOOL_NAMES.findEntities);
      const personal = conversation.temporary !== 'unpersonalized';
      const instructions = /<instructions>\r?\n([\s\S]*?)\r?\n<\/instructions>/.exec(
        conversation.systemPrompt,
      )?.[1] ?? '';
      const hostedTools = await melious.tools(apiKey);
      conversations.update(conversation.id, {
        systemPrompt: systemPromptFor({
          name: personal ? asker.name : null,
          instructions,
          memory,
          images,
          temporary: conversation.temporary,
          entities,
        }),
        tools: chatTools({ memory, images, entities }, hostedTools),
      });
      return conversations.find(conversation.id) ?? conversation;
    },

    /**
     * Reads the entities attached to a message, as it is sent: each one's data, and a file's
     * content (`MAX_ATTACHMENT_BYTES` at most: past it, its data alone). One out of reach
     * refuses the message.
     */
    async readAttached(asker: Asker, input: TurnInput): Promise<ReadEntity[]> {
      if (input.kind !== 'message' || input.entities.length === 0) return [];
      const { session } = asker;
      let types: EntityTypeDefinition[];
      try {
        types = await entities.types(session);
      } catch (error) {
        throw unreachable(error, 'The entities could not be read');
      }
      const read: ReadEntity[] = [];
      for (const attached of input.entities) {
        const { via, ...ref } = attached;
        const type = types.find((candidate) => candidate.id === ref.type);
        let result: Awaited<ReturnType<EntityGateway['read']>>;
        try {
          if (!type) throw new EntityCallError(404, `No type \`${ref.type}\` now.`);
          result = await entities.read(session, ref, via);
        } catch (error) {
          throw unreachable(error, 'An attached entity can’t be reached any more');
        }
        const title = entityTitleOf(type, result.entity.data) || ref.id;
        const json = JSON.stringify(result.entity.data) ?? 'null';
        const cut = json.length > MAX_SNAPSHOT_LENGTH;
        const file = entityFileOf(type, result.entity.data);
        let content: ReadEntity['content'];
        let fileNote: string | null = null;
        if (file && type.file) {
          const fetched = await entities
            .content(session, ref, type.file.operation, via, MAX_ATTACHMENT_BYTES)
            .catch((error: unknown) => {
              if (!(error instanceof EntityCallError)) throw error;
              fileNote = `Its content could not be read (${error.message}): its data alone is given.`;
              return undefined;
            });
          if (fetched) {
            content = {
              name: file.name || title,
              contentType: file.contentType || fetched.contentType,
              content: fetched.content,
            };
          } else if (!fileNote) {
            fileNote = `Its content is larger than ${MAX_ATTACHMENT_BYTES / (1024 * 1024)} MB: its data alone is given.`;
          }
        }
        read.push({
          snapshot: {
            ...ref,
            via,
            title,
            providerName: result.provider.name,
            file: content !== undefined,
            data: cut ? json.slice(0, MAX_SNAPSHOT_LENGTH) : json,
            cut,
            fileNote,
          },
          content,
        });
      }
      return read;
    },

    /**
     * Checks a turn's input against the conversation, and saves its messages: in a new
     * conversation named `conversationId` when there is none (`record` undefined).
     */
    async save(
      asker: Asker,
      conversationId: string,
      record: ConversationRecord | undefined,
      input: TurnInput,
      attachedEntities: readonly ReadEntity[],
      apiKey: string,
    ): Promise<SavedTurn> {
      const tree = createMessageTree(record ? messages.listByConversation(record.id) : []);
      const preferred = preferences.get(asker.accountId);
      const effort = input.effort ?? record?.effort ?? preferred.effort;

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
          effort,
        });
        return { conversation: record, person, answer };
      }

      const parent = input.parentId === null ? undefined : tree.find(input.parentId);
      if (input.parentId !== null && parent?.author !== 'assistant') {
        throw new HTTPException(400, {
          message: 'A message follows an answer, or starts the conversation.',
        });
      }
      if (record?.temporary === 'unpersonalized' && input.entities.length > 0) {
        throw new HTTPException(400, {
          message: 'A temporary chat that knows nothing of you takes no entities.',
        });
      }
      const attached = files.attachable(asker.accountId, record?.id ?? null, input.fileIds);
      const conversation =
        record ?? (await startConversation(conversationId, asker, input, effort, apiKey));
      files.link(
        attached.map((file) => file.id),
        conversation.id,
      );
      const attachments: Attachment[] = attached.map((file) => ({
        fileId: file.id,
        name: file.name,
        mode: attachmentModeOf(file),
      }));
      // An attached entity's content (a drive's document) follows the attachments' way.
      for (const { content } of attachedEntities) {
        if (!content) continue;
        const kept = await files.keep({
          ...content,
          name: files.freeName(conversation.id, content.name),
          accountId: asker.accountId,
          conversationId: conversation.id,
        });
        attachments.push({
          fileId: kept.id,
          name: kept.name,
          mode: attachmentModeOf(kept),
          fromEntity: true,
        });
      }
      const personal = conversation.temporary !== 'unpersonalized';
      const page = personal ? input.page : undefined;
      const person = messages.createPerson({
        conversationId: conversation.id,
        parentId: input.parentId,
        // Its files are given to Melious, and its context written, as the answer starts.
        content: {
          text: input.text,
          attachments,
          projectFiles: [],
          context: '',
          entities: attachedEntities.map(({ snapshot }) => snapshot),
          ...(page && {
            page: {
              pageId: page.pageId,
              actions: hasPageActions(conversation)
                ? page.context.actions.map(({ name }) => name)
                : [],
            },
          }),
        },
      });
      const answer = messages.createAnswer({
        conversationId: conversation.id,
        parentId: person.id,
        model: CHAT_MODEL,
        effort,
      });
      return { conversation, person, answer };
    },
  };
}

export type TurnMessages = ReturnType<typeof createTurnMessages>;
