import {
  useCapabilities,
  useConversation,
  useKeepTurn,
} from '@ismou-workspace/artemis-contracts/client';
import { ErrorAlert, Panel, Skeleton, Stack, usePageTitle } from '@ismou-workspace/ui';
import { ApiError } from '@ismou-workspace/web-kit';
import { useParams } from 'react-router';
import { ArtemisChat } from '../features/chat/artemis-chat';
import { useMessages } from '../translations';

const NOT_FOUND = 404;

function ConversationContent({ conversationId }: { conversationId: string }) {
  const t = useMessages();
  const conversation = useConversation(conversationId);
  // The answer started on the page before (the assistant's panel) streams on while this loads.
  useKeepTurn(conversationId);
  const canSend = useCapabilities().data?.assistant ?? true;
  // A side chat not started yet is not held: its first message starts it, under this same id.
  const notStarted =
    conversation.error instanceof ApiError && conversation.error.status === NOT_FOUND;
  const title = conversation.data?.title ?? t.conversations.untitled;
  usePageTitle(conversation.data ? title : undefined);

  if (conversation.isError && !notStarted) {
    return (
      <Stack className="p-(--frame-gutter)">
        <ErrorAlert title={t.conversations.loadFailed} error={conversation.error} />
      </Stack>
    );
  }
  if (!conversation.data && !notStarted) {
    return (
      <Stack className="p-(--frame-gutter)">
        <Skeleton className="h-24 rounded-lg" />
      </Stack>
    );
  }
  return (
    <ArtemisChat
      conversationId={conversationId}
      conversation={conversation.data}
      title={title}
      canSend={canSend}
    />
  );
}

/** A side chat with Artemis, the version shown. */
export function ConversationPage() {
  const { conversationId = '' } = useParams();
  return (
    <Panel className="flex-1">
      {/* Another conversation starts afresh: its composer, its model, its attachments. */}
      <ConversationContent key={conversationId} conversationId={conversationId} />
    </Panel>
  );
}
