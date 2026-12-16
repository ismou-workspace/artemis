import { randomUUID } from 'node:crypto';
import type {
  ConversationRecord,
  ConversationRepository,
  NewConversation,
} from '../conversations/conversation.repository';
import type { MeliousGateway } from '../melious/melious.gateway';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import type { SkillService } from '../skills/skill.service';
import { chatTools } from './chat-tools';
import { newSecret } from './system-context';
import { systemPromptFor } from './system-prompt';

/** The hosted tools Melious offers, given to a conversation as it starts. */
export type HostedTools = Parameters<typeof chatTools>[1];

export interface ConversationStarterOptions {
  conversations: Pick<ConversationRepository, 'findMain' | 'create'>;
  settings: Pick<ServiceSettingsService, 'capabilities' | 'get'>;
  skills: Pick<SkillService, 'forConversation'>;
  melious: Pick<MeliousGateway, 'tools'>;
}

/**
 * Conversations as they start: what Melious is given in all of them (its prompt, its tools and
 * the account's skills), chosen once here. Both a side conversation's first message and the main
 * conversation start this way.
 */
export function createConversationStarter({
  conversations,
  settings,
  skills,
  melious,
}: ConversationStarterOptions) {
  /** A conversation starting now, under the id given: what Melious is given in all of it. */
  function newConversationFor(
    accountId: string,
    { id, isMain }: { id: string; isMain: boolean },
    hosted: HostedTools,
  ): NewConversation {
    const { visuals, imageGeneration: images } = settings.capabilities();
    const secret = newSecret();
    return {
      id,
      accountId,
      isMain,
      systemPrompt: systemPromptFor({ secret, visuals, images }),
      secret,
      tools: chatTools({ images }, hosted),
      skills: skills.forConversation(accountId),
    };
  }

  return {
    newConversationFor,

    /**
     * The account's main conversation, created empty when it does not exist yet. Its hosted tools
     * are fetched first: the check and the creation after that run without a wait, so two
     * requests cannot both create it.
     */
    async ensureMain(accountId: string): Promise<ConversationRecord> {
      const existing = conversations.findMain(accountId);
      if (existing) return existing;
      const hosted = await melious.tools(settings.get('melious').key);
      const created = conversations.findMain(accountId);
      if (created) return created;
      return conversations.create(
        newConversationFor(accountId, { id: randomUUID(), isMain: true }, hosted),
      );
    },
  };
}

export type ConversationStarter = ReturnType<typeof createConversationStarter>;
