import type { Agent } from '@ismou-workspace/artemis-contracts';
import { useConversation } from '@ismou-workspace/artemis-contracts/client';
import { ErrorAlert, Skeleton, Stack, usePageTitle } from '@ismou-workspace/ui';
import { ApiError } from '@ismou-workspace/web-kit';
import { useMessages } from '../../translations';
import { ChatIntro } from '../chat/chat-intro';
import { ConversationChat } from '../chat/conversation-chat';
import { AgentMascot } from './agent-mascot';

const NOT_FOUND = 404;

export interface AgentChatProps {
  agent: Agent;
  /** Melious is set up: messages can be sent. */
  canSend: boolean;
}

/**
 * An agent's chat: its conversation, the agent's mascot and name centred above the messages (no
 * bar). The conversation starts with the first message: until then, none is read.
 */
export function AgentChat({ agent, canSend }: AgentChatProps) {
  const t = useMessages();
  const conversation = useConversation(agent.conversationId);
  const notStarted =
    conversation.error instanceof ApiError && conversation.error.status === NOT_FOUND;
  usePageTitle(agent.name);

  if (conversation.isError && !notStarted) {
    return (
      <Stack gap="md" className="h-full p-(--frame-gutter)">
        <ErrorAlert title={t.conversations.loadFailed} error={conversation.error} />
      </Stack>
    );
  }
  if (!conversation.data && !notStarted) {
    return (
      <Stack gap="md" className="h-full p-(--frame-gutter)">
        <Skeleton className="h-24 w-full rounded-lg" />
      </Stack>
    );
  }
  return (
    <div className="h-full min-h-0">
      <ConversationChat
        conversationId={agent.conversationId}
        conversation={conversation.data}
        header={(running) => (
          <Stack gap="xs" align="center" className="text-center">
            <AgentMascot look={agent} size={56} label={agent.name} thinking={running} />
            <span className="font-semibold text-base">{agent.name}</span>
          </Stack>
        )}
        placeholder={t.agents.placeholder(agent.name)}
        canSend={canSend}
        intro={
          <ChatIntro
            canSend={canSend}
            mascot={<AgentMascot look={agent} size={96} label={agent.name} />}
          />
        }
      />
    </div>
  );
}
