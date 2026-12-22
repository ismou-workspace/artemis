import type { Conversation } from '@ismou-workspace/artemis-contracts';
import { NameBubble } from '@ismou-workspace/ui';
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
 * Artemis's mascot, standing on a bubble naming it. While Artemis works, the bubble grows to hold
 * what it does, under the name. The room under the mascot is always that of the grown bubble: the
 * thread never moves when the status comes and goes.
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
    <div className="flex flex-col items-center text-center">
      {/* Over the bubble, its foot just on it. */}
      <ArtemisMascot size={72} thinking={running} className="relative z-10" />
      <div className="relative -mt-3.5 flex h-11 w-full justify-center">
        <NameBubble
          name={title}
          status={status.visible ? status.label : undefined}
          className="pointer-events-auto h-fit"
        />
      </div>
    </div>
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
