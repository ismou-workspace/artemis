import type { Conversation } from '@ismou-workspace/artemis-contracts';
import { ChatStatus } from '@ismou-workspace/ui';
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
 * Artemis's mascot, standing on a bubble naming it. While Artemis works, the
 * bubble grows to hold what it does, under the name. The room under the mascot is always that of
 * the grown bubble: the thread never moves when the status comes and goes.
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
        <div className="pointer-events-auto flex h-fit max-w-64 flex-col items-center rounded-2xl border border-border bg-panel px-3 py-0.5 shadow-sm">
          <span className="max-w-full truncate font-semibold text-xs leading-5">{title}</span>
          <div
            className={`grid max-w-full transition-all duration-300 motion-reduce:transition-none ${
              status.visible
                ? 'grid-cols-[1fr] grid-rows-[1fr] opacity-100'
                : 'grid-cols-[0fr] grid-rows-[0fr] opacity-0'
            }`}
          >
            <div className="min-h-0 min-w-0 overflow-hidden">
              <ChatStatus aria-live="off" className="text-muted-foreground text-xs leading-4">
                {status.label}
              </ChatStatus>
            </div>
          </div>
        </div>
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
