import { Button, EmptyState, ErrorAlert, Panel, Skeleton, Stack } from '@ismou-workspace/ui';
import { ApiError } from '@ismou-workspace/web-kit';
import { ChatsCircleIcon } from '@phosphor-icons/react';
import { Link, useParams } from 'react-router';
import { ARTEMIS_WEB_PATHS } from '../app.paths';
import { ConversationChat } from '../features/chat/conversation-chat';
import { useKeepTurn } from '../features/chat/use-turn';
import { useConversation } from '../features/conversations/use-conversations';
import { useCapabilities } from '../features/settings/use-capabilities';
import { useMessages } from '../translations';

const NOT_FOUND = 404;

function ConversationContent({ conversationId }: { conversationId: string }) {
  const t = useMessages().conversations;
  const conversation = useConversation(conversationId);
  // The answer started on the page before (a new conversation) streams on while this one loads.
  useKeepTurn(conversationId);
  const canSend = useCapabilities().data?.assistant ?? true;

  if (conversation.isError) {
    if (conversation.error instanceof ApiError && conversation.error.status === NOT_FOUND) {
      return (
        <EmptyState
          variant="plain"
          className="h-full"
          icon={<ChatsCircleIcon />}
          title={t.notFound}
          description={t.notFoundDescription}
          action={
            <Button asChild variant="outline">
              <Link to={ARTEMIS_WEB_PATHS.home}>{t.startNew}</Link>
            </Button>
          }
        />
      );
    }
    return (
      <Stack className="p-(--frame-gutter)">
        <ErrorAlert title={t.loadFailed} error={conversation.error} />
      </Stack>
    );
  }
  if (!conversation.data) {
    return (
      <Stack gap="lg" className="mx-auto w-full max-w-3xl p-(--frame-gutter)">
        <Skeleton className="h-10 w-1/2 self-end rounded-xl" />
        <Skeleton className="h-24 w-full rounded-lg" />
      </Stack>
    );
  }
  return <ConversationChat conversation={conversation.data} canSend={canSend} />;
}

/** One conversation, the version shown. */
export function ConversationPage() {
  const { conversationId = '' } = useParams();
  return (
    <Panel className="flex-1">
      {/* Another conversation starts afresh: its composer, its model, its attachments. */}
      <ConversationContent key={conversationId} conversationId={conversationId} />
    </Panel>
  );
}
