import { useAgents, useCapabilities } from '@ismou-workspace/artemis-contracts/client';
import { Button, EmptyState, ErrorAlert, Panel, Skeleton, Stack } from '@ismou-workspace/ui';
import { RobotIcon } from '@phosphor-icons/react';
import { Link, useParams } from 'react-router';
import { ARTEMIS_WEB_PATHS } from '../app.paths';
import { AgentChat } from '../features/agents/agent-chat';
import { useMessages } from '../translations';

/** One agent: its chat, with the conversation it holds with the person. */
export function AgentPage() {
  const t = useMessages().agents;
  const { agentId = '' } = useParams();
  const agents = useAgents();
  // Until Artemis says otherwise, it can answer: the composer doesn't flicker on.
  const canSend = useCapabilities().data?.assistant ?? true;
  const agent = agents.data?.find((entry) => entry.id === agentId);

  if (agents.isError) {
    return (
      <Panel className="flex-1">
        <Stack className="p-(--frame-gutter)">
          <ErrorAlert title={t.loadFailed} error={agents.error} />
        </Stack>
      </Panel>
    );
  }
  if (agents.data && !agent) {
    return (
      <Panel className="flex-1">
        <EmptyState
          variant="plain"
          className="h-full"
          icon={<RobotIcon />}
          title={t.notFound}
          description={t.notFoundDescription}
          action={
            <Button asChild variant="outline">
              <Link to={ARTEMIS_WEB_PATHS.home}>{t.back}</Link>
            </Button>
          }
        />
      </Panel>
    );
  }
  return (
    <Panel className="flex-1">
      {agent ? (
        <AgentChat key={agent.id} agent={agent} canSend={canSend} />
      ) : (
        <Stack className="p-(--frame-gutter)">
          <Skeleton className="h-24 rounded-lg" />
        </Stack>
      )}
    </Panel>
  );
}
