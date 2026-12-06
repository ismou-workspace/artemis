import { Panel } from '@ismou-workspace/ui';
import { ChatIntro } from '../features/chat/chat-intro';
import { ConversationChat } from '../features/chat/conversation-chat';
import { useCapabilities } from '../features/settings/use-capabilities';

/** A new conversation: its first message starts it. */
export function NewConversationPage() {
  // Until Artemis says otherwise, it can answer: the composer doesn't flicker on.
  const canSend = useCapabilities().data?.assistant ?? true;
  return (
    <Panel className="flex-1">
      <ConversationChat canSend={canSend} intro={<ChatIntro canSend={canSend} />} />
    </Panel>
  );
}
