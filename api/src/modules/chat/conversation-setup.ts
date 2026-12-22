import type {
  ConversationRecord,
  ConversationRepository,
} from '../conversations/conversation.repository';
import type { ModelCatalog } from '../models/model-catalog';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import type { WebService } from '../web/web.service';
import { type ChatTool, chatTools } from './chat-tools';
import { newSecret } from './system-context';
import { systemPromptFor } from './system-prompt';

/** What a model is given with every request of an answer, its messages aside. */
export interface ConversationSetup {
  /** The name of the tag the conversation's system context is written under: its own, for good. */
  secret: string;
  system: string;
  tools: ChatTool[];
  /** The person has a computer (Dormice): its tools, and the memory and skills kept on it. */
  sandbox: boolean;
}

export interface ConversationSetupOptions {
  conversations: Pick<ConversationRepository, 'update'>;
  settings: Pick<ServiceSettingsService, 'capabilities'>;
  models: Pick<ModelCatalog, 'nameOf' | 'providerNameOf'>;
  web: Pick<WebService, 'toolsFor'>;
}

/**
 * The setup of a conversation's next answer, from what is set up now: a conversation keeps none of
 * it, so what an administrator connects or removes reaches every conversation at its next answer.
 */
export function createConversationSetup({
  conversations,
  settings,
  models,
  web,
}: ConversationSetupOptions) {
  return async function setupOf(conversation: ConversationRecord): Promise<ConversationSetup> {
    const { model } = conversation;
    const { visuals, imageGeneration: images, sandbox } = settings.capabilities();
    const webTools = await web.toolsFor(model);
    const secret = conversation.secret ?? newSecret();
    // Conversations from before secrets have none: their next answer gives one.
    if (!conversation.secret) conversations.update(conversation.id, { secret });
    return {
      secret,
      system: systemPromptFor({
        secret,
        visuals,
        images,
        sandbox,
        main: conversation.isMain,
        web: webTools.length > 0,
        model: models.nameOf(model),
        provider: models.providerNameOf(model),
      }),
      tools: chatTools({ images, sandbox }, webTools),
      sandbox,
    };
  };
}

export type SetupOf = ReturnType<typeof createConversationSetup>;
