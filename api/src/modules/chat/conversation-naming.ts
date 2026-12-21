import type { Logger } from '@ismou-workspace/server-kit';
import type { ConversationRepository } from '../conversations/conversation.repository';
import type { ModelTasks } from './model-tasks';
import type { Job } from './turn-job';
import type { TurnHandle } from './turn-registry';

/** How long naming a conversation may take. */
const TITLE_TIMEOUT_MS = 20_000;

/** The longest title made from the first message itself, when Melious gave none. */
const FALLBACK_TITLE_LENGTH = 60;

export interface ConversationNamingOptions {
  conversations: Pick<ConversationRepository, 'find' | 'update'>;
  tasks: Pick<ModelTasks, 'title'>;
  logger: Logger;
}

/**
 * Names a conversation after its first message, as its answer is written: Melious writes a title,
 * or the message's start names it when Melious gives none.
 */
export function createConversationNaming({
  conversations,
  tasks,
  logger,
}: ConversationNamingOptions) {
  return {
    /**
     * Names the conversation, and tells the pages following the answer. Stopping the answer stops
     * the naming too: the answer's end waits for it.
     */
    async name(job: Job, { emit, signal }: Pick<TurnHandle, 'emit' | 'signal'>): Promise<void> {
      const { text, attachments } = job.person.content;
      let title: string | undefined;
      if (text) {
        title = await tasks
          .title(
            job.conversation.model,
            text,
            AbortSignal.any([signal, AbortSignal.timeout(TITLE_TIMEOUT_MS)]),
          )
          .catch((error: unknown) => {
            if (!signal.aborted) {
              logger.warn(
                { err: error, conversationId: job.conversation.id },
                'The model gave no title.',
              );
            }
            return undefined;
          });
      }
      const fallback = text
        ? text.replace(/\s+/g, ' ').slice(0, FALLBACK_TITLE_LENGTH).trim()
        : attachments[0]?.name;
      const named = title ?? fallback;
      const current = conversations.find(job.conversation.id);
      if (!named || !current || current.title !== null) return;
      conversations.update(current.id, { title: named });
      emit({ type: 'title', title: named });
    },
  };
}

export type ConversationNaming = ReturnType<typeof createConversationNaming>;
