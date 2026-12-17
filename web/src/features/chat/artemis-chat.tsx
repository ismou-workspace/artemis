import type { Conversation } from '@ismou-workspace/artemis-contracts';
import { ChatStatus, Stack } from '@ismou-workspace/ui';
import { useMessages } from '../../translations';
import { ArtemisMascot } from '../assistant/artemis-mascot';
import { ChatIntro } from './chat-intro';
import { ConversationChat } from './conversation-chat';
import { currentStepLabel } from './current-step';
import { useDwellLabel } from './use-dwell-label';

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
 * Artemis's name, and what it is doing right under it. The line has its room whether Artemis works
 * or not (the thread under it never moves when it comes and goes), and it fades rather than cuts.
 */
function ArtemisHeader({
  title,
  running,
  label,
}: {
  title: string;
  running: boolean;
  label: string;
}) {
  const status = useDwellLabel(running ? label : undefined);
  return (
    <Stack gap="xs" align="center" className="text-center">
      <ArtemisMascot size={56} thinking={running} />
      <Stack gap="none" align="center">
        <span className="font-semibold text-base leading-6">{title}</span>
        <div className="h-5">
          <ChatStatus
            aria-live="off"
            className={`text-muted-foreground leading-5 transition-opacity duration-300 ${
              status.visible ? 'opacity-100' : 'opacity-0'
            }`}
          >
            {status.label}
          </ChatStatus>
        </div>
      </Stack>
    </Stack>
  );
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
          <ArtemisHeader
            title={title}
            running={running}
            label={currentStepLabel(answer?.parts ?? [], t.chat.status)}
          />
        )}
        intro={<ChatIntro canSend={canSend} mascot={<ArtemisMascot size={96} />} />}
        placeholder={t.assistant.placeholder}
        canSend={canSend}
      />
    </div>
  );
}
