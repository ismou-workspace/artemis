import {
  useCapabilities,
  useConversation,
  useKeepTurn,
  useMainConversation,
} from '@ismou-workspace/artemis-contracts/client';
import { ErrorAlert, Panel, Skeleton, Stack } from '@ismou-workspace/ui';
import { ArtemisMascot } from '../features/assistant/artemis-mascot';
import { ArtemisChat } from '../features/chat/artemis-chat';
import { ChatIntro } from '../features/chat/chat-intro';
import { useMessages } from '../translations';

/**
 * The home page: Artemis's main conversation, the one its panel writes in. Without Melious the
 * server holds no main conversation yet: the page says what is missing instead.
 */
export function HomePage() {
  const t = useMessages();
  const canSend = useCapabilities().data?.assistant ?? true;
  const main = useMainConversation();
  const conversation = useConversation(main.data?.id);
  // The answer started on the page before (the assistant's panel) streams on while this loads.
  useKeepTurn(main.data?.id);

  if (main.isError && !canSend) {
    return (
      <Panel className="flex-1">
        <Stack className="h-full items-center justify-center p-(--frame-gutter)">
          <ChatIntro canSend={false} mascot={<ArtemisMascot size={96} />} />
        </Stack>
      </Panel>
    );
  }
  if (main.isError) {
    return (
      <Panel className="flex-1">
        <Stack className="p-(--frame-gutter)">
          <ErrorAlert title={t.conversations.loadFailed} error={main.error} />
        </Stack>
      </Panel>
    );
  }
  return (
    <Panel className="flex-1">
      {main.data ? (
        <ArtemisChat
          conversationId={main.data.id}
          conversation={conversation.data ?? main.data}
          title={t.layout.appName}
          canSend={canSend}
        />
      ) : (
        <Stack className="p-(--frame-gutter)">
          <Skeleton className="h-24 rounded-lg" />
        </Stack>
      )}
    </Panel>
  );
}
