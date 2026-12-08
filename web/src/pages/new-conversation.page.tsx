import type { TemporaryMode } from '@ismou-workspace/artemis-contracts';
import { useCapabilities } from '@ismou-workspace/artemis-contracts/client';
import { Panel, PanelCorner } from '@ismou-workspace/ui';
import { useState } from 'react';
import { ChatIntro } from '../features/chat/chat-intro';
import { ConversationChat } from '../features/chat/conversation-chat';
import { TemporaryChatControls, TemporaryChatIntro } from '../features/chat/temporary-chat';

/** A new conversation: its first message starts it, kept or temporary. */
export function NewConversationPage() {
  // Until Artemis says otherwise, it can answer: the composer doesn't flicker on.
  const canSend = useCapabilities().data?.assistant ?? true;
  const [temporary, setTemporary] = useState<TemporaryMode>();
  return (
    <Panel className="flex-1">
      {canSend && (
        <PanelCorner>
          <TemporaryChatControls mode={temporary} onModeChange={setTemporary} />
        </PanelCorner>
      )}
      <ConversationChat
        canSend={canSend}
        temporary={temporary}
        intro={
          <>
            <ChatIntro canSend={canSend} />
            {canSend && temporary && <TemporaryChatIntro mode={temporary} />}
          </>
        }
      />
    </Panel>
  );
}
