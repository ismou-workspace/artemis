import {
  type ConversationFile,
  type Effort,
  MAX_ATTACHMENT_BYTES,
  type TurnInputSchema,
} from '@ismou-workspace/artemis-contracts';
import { type EntityTypeDefinition, entityFileOf, entityTitleOf } from '@ismou-workspace/contracts';
import { HTTPException } from 'hono/http-exception';
import type { z } from 'zod';
import type { AgentRepository } from '../agents/agent.repository';
import type {
  ConversationRecord,
  ConversationRepository,
} from '../conversations/conversation.repository';
import { conversationNotFound, turnRunning } from '../conversations/conversation.service';
import type {
  AnswerRecord,
  MessageRepository,
  PersonMessageRecord,
} from '../conversations/message.repository';
import type { Attachment, EntitySnapshot } from '../conversations/message-content';
import { createMessageTree } from '../conversations/message-tree';
import { EntityCallError, type EntityGateway } from '../entities/entity.gateway';
import type { ConversationFileService } from '../files/conversation-file.service';
import type { MeliousGateway } from '../melious/melious.gateway';
import type { PreferencesService } from '../preferences/preferences.service';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import type { SkillService } from '../skills/skill.service';
import { chatTools } from './chat-tools';
import { attachmentModeOf } from './file-content';
import { CHAT_MODEL } from './melious.client';
import { newSecret } from './system-context';
import { systemPromptFor } from './system-prompt';
import { type Asker, hasPageActions } from './turn-job';

/** The longest snapshot of an attached entity's data, as JSON characters. */
export const MAX_SNAPSHOT_LENGTH = 20_000;

export type TurnInput = z.output<typeof TurnInputSchema>;

/** The tools Melious hosts, given to a new conversation. */
type HostedTools = Parameters<typeof chatTools>[1];

/** An entity attached to a message, read as it is sent: its snapshot and a file's content. */
export interface ReadEntity {
  snapshot: EntitySnapshot;
  content?: { name: string; contentType: string; content: Uint8Array };
}

/** A file kept from an attached entity (its content), and the id of the entity it comes from. */
interface KeptEntityFile {
  file: ConversationFile;
  entityId: string;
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
  agents: Pick<AgentRepository, 'findByConversation'>;
  files: Pick<ConversationFileService, 'attachable' | 'link' | 'keep' | 'freeName' | 'deleteByIds'>;
  preferences: Pick<PreferencesService, 'get'>;
  settings: Pick<ServiceSettingsService, 'capabilities'>;
  melious: Pick<MeliousGateway, 'tools'>;
  skills: Pick<SkillService, 'forConversation'>;
  /** The core's entities, for the person asking. */
  entities: EntityGateway;
}

/** Where a turn's messages go: the conversation they are saved in, new when `record` is none. */
export interface TurnTarget {
  conversationId: string;
  /** The agent the new conversation belongs to; `null` for an Artemis conversation. */
  agentId: string | null;
  record: ConversationRecord | undefined;
}

/**
 * The messages of a turn: a new conversation (with what Melious is given in all of it), the
 * entities attached read as the message is sent, the person's message and the answer to write
 * saved.
 */
export function createTurnMessages({
  conversations,
  messages,
  agents,
  files,
  preferences,
  settings,
  melious,
  skills,
  entities,
}: TurnMessagesOptions) {
  /** A new conversation, under the id its client chose, with what Melious is given in all of it. */
  function createConversation(
    target: TurnTarget,
    asker: Asker,
    effort: Effort,
    hosted: HostedTools,
  ): ConversationRecord {
    const { visuals, imageGeneration: images } = settings.capabilities();
    const secret = newSecret();
    return conversations.create({
      id: target.conversationId,
      accountId: asker.accountId,
      agentId: target.agentId,
      effort,
      systemPrompt: systemPromptFor({ secret, visuals, images }),
      secret,
      tools: chatTools({ images }, hosted),
      skills: skills.forConversation(asker.accountId),
    });
  }

  /**
   * Keeps the content of the attached entities that have some (a drive's document) in the
   * conversation, into `kept`, with the entity each comes from. Asynchronous: the turn's checks
   * come after it, in `writeTurn`.
   */
  async function keepContent(
    asker: Asker,
    conversationId: string,
    attachedEntities: readonly ReadEntity[],
    kept: KeptEntityFile[],
  ): Promise<void> {
    for (const { snapshot, content } of attachedEntities) {
      if (!content) continue;
      const file = await files.keep({
        ...content,
        name: files.freeName(conversationId, content.name),
        accountId: asker.accountId,
        conversationId,
      });
      kept.push({ file, entityId: snapshot.id });
    }
  }

  /**
   * The conversation a turn writes to, as it stands when the turn is about to be written: the
   * awaits before it may have seen it gone, taken by a first message of its own, or its agent
   * deleted.
   */
  function claim(target: TurnTarget): ConversationRecord | undefined {
    const record = conversations.find(target.conversationId);
    if (target.record) {
      if (!record) throw conversationNotFound();
      return record;
    }
    if (record) throw turnRunning();
    if ((agents.findByConversation(target.conversationId)?.id ?? null) !== target.agentId) {
      throw conversationNotFound();
    }
    return undefined;
  }

  /**
   * Writes a turn's messages. Synchronous on purpose: nothing awaited between the checks and the
   * writes, so the checks still hold when the writes are made.
   */
  function writeTurn(
    asker: Asker,
    target: TurnTarget,
    input: TurnInput,
    attachedEntities: readonly ReadEntity[],
    kept: readonly KeptEntityFile[],
    hosted: HostedTools,
  ): SavedTurn {
    const record = claim(target);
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
    const attached = files.attachable(asker.accountId, record?.id ?? null, input.fileIds);
    const conversation = record ?? createConversation(target, asker, effort, hosted);
    files.link(
      attached.map((file) => file.id),
      conversation.id,
    );
    const attachments: Attachment[] = [
      ...attached.map((file) => ({
        fileId: file.id,
        name: file.name,
        mode: attachmentModeOf(file),
      })),
      // An attached entity's content (a drive's document) follows the attachments' way.
      ...kept.map(({ file, entityId }) => ({
        fileId: file.id,
        name: file.name,
        mode: attachmentModeOf(file),
        fromEntity: true,
        entityId,
      })),
    ];
    const person = messages.createPerson({
      conversationId: conversation.id,
      parentId: input.parentId,
      // Its files are given to Melious, and its context written, as the answer starts.
      content: {
        text: input.text,
        attachments,
        context: '',
        entities: attachedEntities.map(({ snapshot }) => snapshot),
        ...(input.page && {
          page: {
            pageId: input.page.pageId,
            actions: hasPageActions(conversation)
              ? input.page.context.actions.map(({ name }) => name)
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
  }

  return {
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
     * conversation (`target.record` undefined) started under `target.conversationId`. What the
     * awaits keep is removed when the checks then refuse the turn.
     */
    async save(
      asker: Asker,
      target: TurnTarget,
      input: TurnInput,
      attachedEntities: readonly ReadEntity[],
      apiKey: string,
    ): Promise<SavedTurn> {
      const kept: KeptEntityFile[] = [];
      try {
        const hosted: HostedTools = target.record ? [] : await melious.tools(apiKey);
        await keepContent(asker, target.conversationId, attachedEntities, kept);
        return writeTurn(asker, target, input, attachedEntities, kept, hosted);
      } catch (error) {
        await files.deleteByIds(kept.map(({ file }) => file.id));
        throw error;
      }
    },
  };
}

export type TurnMessages = ReturnType<typeof createTurnMessages>;
