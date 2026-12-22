import { randomUUID } from 'node:crypto';
import type {
  ConversationRecord,
  ConversationRepository,
  NewConversation,
} from '../conversations/conversation.repository';

import type { ModelCatalog } from '../models/model-catalog';
import { newSecret } from './system-context';

export interface ConversationStarterOptions {
  conversations: Pick<ConversationRepository, 'findMain' | 'create'>;
  models: Pick<ModelCatalog, 'defaultRef'>;
}

/**
 * Conversations as they start: a side conversation's first message and the main conversation both
 * start this way. What the model is given is not theirs to keep (`createConversationSetup`).
 */
export function createConversationStarter({ conversations, models }: ConversationStarterOptions) {
  /** A conversation starting now, under the id given, answered by `model`. */
  function newConversationFor(
    accountId: string,
    { id, isMain }: { id: string; isMain: boolean },
    model: string,
  ): NewConversation {
    return { id, accountId, isMain, model, secret: newSecret() };
  }

  return {
    newConversationFor,

    /** The account's main conversation, created empty when it does not exist yet. */
    async ensureMain(accountId: string): Promise<ConversationRecord> {
      const existing = conversations.findMain(accountId);
      if (existing) return existing;
      const model = await models.defaultRef('chat');
      // Again after the wait: two requests must not both create it.
      return (
        conversations.findMain(accountId) ??
        conversations.create(
          newConversationFor(accountId, { id: randomUUID(), isMain: true }, model),
        )
      );
    },
  };
}

export type ConversationStarter = ReturnType<typeof createConversationStarter>;
