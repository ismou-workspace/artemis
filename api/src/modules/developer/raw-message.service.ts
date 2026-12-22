import { HTTPException } from 'hono/http-exception';
import type { LocalMessageFile } from '../chat/file-content';
import { withoutComputerBlocks } from '../chat/system-context';
import { steerBlocks, userMessageBlocks } from '../chat/user-message';
import type { createMessageRepository } from '../conversations/message.repository';
import type { ConversationFileService } from '../files/conversation-file.service';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import { rawTextOf } from './raw-message';

export interface RawMessageServiceOptions {
  messages: Pick<ReturnType<typeof createMessageRepository>, 'listByConversation'>;
  files: Pick<ConversationFileService, 'findMany' | 'content'>;
  settings: Pick<ServiceSettingsService, 'capabilities'>;
}

/**
 * A person's message, or a steer, written out as the history gives it to the model: its stored
 * context and tags, its attachments by path when there is a computer, else by content.
 */
export function createRawMessageService({ messages, files, settings }: RawMessageServiceOptions) {
  async function localFiles(ids: readonly string[]) {
    const local = new Map<string, LocalMessageFile>();
    for (const file of files.findMany([...ids])) {
      local.set(file.id, {
        name: file.name,
        contentType: file.contentType,
        content: await files.content(file),
      });
    }
    return local;
  }

  return {
    async of(conversationId: string, messageId: string): Promise<string> {
      const computer = settings.capabilities().sandbox;
      const onComputer = (local: ReadonlyMap<string, LocalMessageFile>) =>
        computer ? new Set(local.keys()) : undefined;
      for (const message of messages.listByConversation(conversationId)) {
        if (message.author === 'person') {
          if (message.id !== messageId) continue;
          const { content } = message;
          const local = await localFiles(content.attachments.map(({ fileId }) => fileId));
          const context = computer ? content.context : withoutComputerBlocks(content.context);
          return rawTextOf(userMessageBlocks({ ...content, context }, local, onComputer(local)));
        }
        for (const step of message.content.steps) {
          const steer = step.steers?.find(({ id, at }) => (id ?? at) === messageId);
          if (!steer) continue;
          const local = await localFiles(steer.fileIds);
          return rawTextOf(steerBlocks(steer, local, onComputer(local)));
        }
      }
      throw new HTTPException(404, { message: 'No such message.' });
    },
  };
}

export type RawMessageService = ReturnType<typeof createRawMessageService>;
