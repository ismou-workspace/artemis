import type { Conversation } from '@ismou-workspace/artemis-contracts';
import { ChatStatus, Stack } from '@ismou-workspace/ui';
import { useMessages } from '../../translations';
import { ArtemisMascot } from '../assistant/artemis-mascot';
import { ChatIntro } from './chat-intro';
import { ConversationChat } from './conversation-chat';
import { currentStepLabel } from './current-step';

export interface ArtemisChatProps {
  conversationId: string;
  /** The conversation as the server keeps it; none before its first message. */
  conversation?: Conversation;
  /** Named at the top of the messages, under Artemis's mascot. */
  title: string;
  /** Melious is set up: messages can be sent. */
  canSend: boolean;
}

/**
 * A chat with Artemis, the main one or a side one: its messages and composer, under Artemis's
 * mascot and the chat's title.
 */
export function ArtemisChat({ conversationId, conversation, title, canSend }: ArtemisChatProps) {
  const t = useMessages();

  return (
    <div className="h-full min-h-0">
      <ConversationChat
        conversationId={conversationId}
        conversation={conversation}
        header={({ running, answer }) => (
          <Stack gap="xs" align="center" className="text-center">
            <ArtemisMascot size={56} thinking={running} />
            <span className="font-semibold text-base">{title}</span>
            {running && (
              <ChatStatus className="text-muted-foreground">
                {currentStepLabel(answer?.parts ?? [], t.chat.status)}
              </ChatStatus>
            )}
          </Stack>
        )}
        intro={<ChatIntro canSend={canSend} mascot={<ArtemisMascot size={96} />} />}
        placeholder={t.assistant.placeholder}
        canSend={canSend}
      />
    </div>
  );
}
