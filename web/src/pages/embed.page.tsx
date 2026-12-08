import type { TurnPage } from '@ismou-workspace/artemis-contracts';
import { useMemo, useState } from 'react';
import { useKeepTurn } from '../features/chat/use-turn';
import { useConversation } from '../features/conversations/use-conversations';
import { EmbedChat } from '../features/embed/embed-chat';
import { useEmbedBridge } from '../features/embed/use-embed-bridge';
import { useCapabilities } from '../features/settings/use-capabilities';

/** Where the embed keeps its conversation: the tab's, so it follows the person across apps. */
export const EMBED_CONVERSATION_KEY = 'artemis.embed.conversation';

function storedConversation(): string | undefined {
  return sessionStorage.getItem(EMBED_CONVERSATION_KEY) ?? undefined;
}

/**
 * Artemis in another app's dock: the tab's current conversation (or a new one), what the page
 * shows going with each message, and the page's actions run when Artemis asks.
 */
export function EmbedPage() {
  const canSend = useCapabilities().data?.assistant ?? true;
  const bridge = useEmbedBridge();
  // One id per load of the page: the server runs a page action only on the load that asked.
  const [pageId] = useState(() => crypto.randomUUID());
  const [conversationId, setConversationId] = useState(storedConversation);
  // The tab's conversation as this load found it: its answer, done, stays closed.
  const [restoredId] = useState(storedConversation);
  const conversation = useConversation(conversationId);
  // A new conversation's answer streams on while the conversation loads.
  useKeepTurn(conversationId);
  // Gone (deleted, or another account's): the embed starts afresh.
  const current = conversation.isError ? undefined : conversation.data;

  const choose = (id: string | undefined) => {
    if (id) sessionStorage.setItem(EMBED_CONVERSATION_KEY, id);
    else sessionStorage.removeItem(EMBED_CONVERSATION_KEY);
    setConversationId(id);
  };

  const host = bridge.host;
  const page = useMemo<TurnPage | undefined>(
    () => (host ? { pageId, host: host.host, context: host.context } : undefined),
    [host, pageId],
  );

  return (
    <EmbedChat
      // Another conversation starts afresh: its composer, its attachments, its answer shown.
      key={current?.id ?? 'new'}
      conversation={current}
      canSend={canSend}
      page={page}
      runPageAction={host ? bridge.runAction : undefined}
      focusRequest={bridge.focusRequest}
      restored={current !== undefined && current.id === restoredId}
      onStarted={choose}
      onNewConversation={() => choose(undefined)}
    />
  );
}
