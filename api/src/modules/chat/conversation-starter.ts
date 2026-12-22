import { randomUUID } from 'node:crypto';
import type {
  ConversationRecord,
  ConversationRepository,
  NewConversation,
} from '../conversations/conversation.repository';

import type { ModelCatalog } from '../models/model-catalog';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import type { SkillService } from '../skills/skill.service';
import type { WebService } from '../web/web.service';
import { type ChatTool, chatTools } from './chat-tools';
import { newSecret } from './system-context';
import { systemPromptFor } from './system-prompt';

export interface ConversationStarterOptions {
  conversations: Pick<ConversationRepository, 'findMain' | 'create'>;
  settings: Pick<ServiceSettingsService, 'capabilities'>;
  models: Pick<ModelCatalog, 'defaultRef' | 'nameOf' | 'providerNameOf'>;
  skills: Pick<SkillService, 'forConversation'>;
  web: Pick<WebService, 'toolsFor'>;
}

/**
 * Conversations as they start: what the model is given in all of them (its prompt, its tools and
 * the account's skills), chosen once here. Both a side conversation's first message and the main
 * conversation start this way.
 */
export function createConversationStarter({
  conversations,
  settings,
  models,
  skills,
  web,
}: ConversationStarterOptions) {
  /** A conversation starting now, under the id given: what the model is given in all of it. */
  function newConversationFor(
    accountId: string,
    { id, isMain }: { id: string; isMain: boolean },
    webTools: readonly ChatTool[],
    model: string,
  ): NewConversation {
    const { visuals, imageGeneration: images, sandbox } = settings.capabilities();
    const secret = newSecret();
    return {
      id,
      accountId,
      isMain,
      model,
      systemPrompt: systemPromptFor({
        secret,
        visuals,
        images,
        sandbox,
        web: webTools.length > 0,
        model: models.nameOf(model),
        provider: models.providerNameOf(model),
      }),
      secret,
      tools: chatTools({ images, sandbox }, webTools),
      skills: skills.forConversation(accountId),
    };
  }

  return {
    newConversationFor,

    /**
     * The account's main conversation, created empty when it does not exist yet. Its web tools
     * are fetched first: the check and the creation after that run without a wait, so two
     * requests cannot both create it.
     */
    async ensureMain(accountId: string): Promise<ConversationRecord> {
      const existing = conversations.findMain(accountId);
      if (existing) return existing;
      const model = await models.defaultRef('chat');
      const webTools = await web.toolsFor(model);
      const created = conversations.findMain(accountId);
      if (created) return created;
      return conversations.create(
        newConversationFor(accountId, { id: randomUUID(), isMain: true }, webTools, model),
      );
    },
  };
}

export type ConversationStarter = ReturnType<typeof createConversationStarter>;
