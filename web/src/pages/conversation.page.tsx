import {
  useCapabilities,
  useConversation,
  useKeepTurn,
} from '@ismou-workspace/artemis-contracts/client';
import {
  Button,
  EmptyState,
  ErrorAlert,
  Panel,
  Skeleton,
  Stack,
  usePageTitle,
} from '@ismou-workspace/ui';
import { ApiError } from '@ismou-workspace/web-kit';
import { ChatsCircleIcon } from '@phosphor-icons/react';
import { Link, useParams } from 'react-router';
import { ARTEMIS_WEB_PATHS } from '../app.paths';
import { ArtemisMascot } from '../features/assistant/artemis-mascot';
import { ConversationChat } from '../features/chat/conversation-chat';
import { useMessages } from '../translations';

const NOT_FOUND = 404;

function ConversationContent({ conversationId }: { conversationId: string }) {
  const t = useMessages();
  const conversation = useConversation(conversationId);
  // The answer started on the page before (the assistant's panel) streams on while this loads.
  useKeepTurn(conversationId);
  const canSend = useCapabilities().data?.assistant ?? true;
  const title = conversation.data?.title ?? t.conversations.untitled;
  usePageTitle(conversation.data ? title : undefined);

  if (conversation.isError) {
    if (conversation.error instanceof ApiError && conversation.error.status === NOT_FOUND) {
      return (
        <EmptyState
          variant="plain"
          className="h-full"
          icon={<ChatsCircleIcon />}
          title={t.conversations.notFound}
          description={t.conversations.notFoundDescription}
          action={
            <Button asChild variant="outline">
              <Link to={ARTEMIS_WEB_PATHS.home}>{t.conversations.startNew}</Link>
            </Button>
          }
        />
      );
    }
    return (
      <Stack className="p-(--frame-gutter)">
        <ErrorAlert title={t.conversations.loadFailed} error={conversation.error} />
      </Stack>
    );
  }
  if (!conversation.data) {
    return (
      <Stack className="p-(--frame-gutter)">
        <Skeleton className="h-24 rounded-lg" />
      </Stack>
    );
  }

  return (
    <div className="h-full min-h-0">
      <ConversationChat
        conversationId={conversationId}
        conversation={conversation.data}
        header={(running) => (
          <Stack gap="xs" align="center" className="text-center">
            <ArtemisMascot size={56} thinking={running} />
            <span className="font-semibold text-base">{title}</span>
          </Stack>
        )}
        placeholder={t.conversations.followUpPlaceholder}
        canSend={canSend}
      />
    </div>
  );
}

/** One Artemis conversation (not an agent's), the version shown. */
export function ConversationPage() {
  const { conversationId = '' } = useParams();
  return (
    <Panel className="flex-1">
      {/* Another conversation starts afresh: its composer, its model, its attachments. */}
      <ConversationContent key={conversationId} conversationId={conversationId} />
    </Panel>
  );
}
