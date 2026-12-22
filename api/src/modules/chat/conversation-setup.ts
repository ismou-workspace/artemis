import type {
  ConversationRecord,
  ConversationRepository,
} from '../conversations/conversation.repository';
import type { ModelCatalog } from '../models/model-catalog';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import type { SkillService } from '../skills/skill.service';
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
  /** The person has a computer (Dormice): its tools, and the memory kept on it. */
  sandbox: boolean;
}

export interface ConversationSetupOptions {
  conversations: Pick<ConversationRepository, 'update'>;
  settings: Pick<ServiceSettingsService, 'capabilities'>;
  models: Pick<ModelCatalog, 'nameOf' | 'providerNameOf'>;
  skills: Pick<SkillService, 'enabled'>;
  web: Pick<WebService, 'toolsFor'>;
}

/**
 * The setup of a conversation's next answer, from what is set up now: a conversation keeps none of
 * it, so what an administrator connects or removes, and the skills the person turns on, reach
 * every conversation at its next answer.
 */
export function createConversationSetup({
  conversations,
  settings,
  models,
  skills,
  web,
}: ConversationSetupOptions) {
  return async function setupOf(conversation: ConversationRecord): Promise<ConversationSetup> {
    const { model, accountId } = conversation;
    const { visuals, imageGeneration: images, sandbox } = settings.capabilities();
    const webTools = await web.toolsFor(model);
    const secret = conversation.secret ?? newSecret();
    // Conversations from before secrets have none: their next answer gives one.
    if (!conversation.secret) conversations.update(conversation.id, { secret });
    const prompt = systemPromptFor({
      secret,
      visuals,
      images,
      sandbox,
      web: webTools.length > 0,
      model: models.nameOf(model),
      provider: models.providerNameOf(model),
    });
    const usable = skills.enabled(accountId);
    return {
      secret,
      system:
        usable.length === 0
          ? prompt
          : `${prompt}\n\nAccount-provided skills (their instructions are below):\n${JSON.stringify(usable)}`,
      tools: chatTools({ images, sandbox }, webTools),
      sandbox,
    };
  };
}

export type SetupOf = ReturnType<typeof createConversationSetup>;
