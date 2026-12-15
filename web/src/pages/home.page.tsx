import { useAgents } from '@ismou-workspace/artemis-contracts/client';
import { Button, EmptyState, ErrorAlert, Panel, Skeleton, Stack } from '@ismou-workspace/ui';
import { RobotIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { agentPath } from '../app.paths';
import { AgentDialog } from '../features/agents/agent-dialog';
import { useMessages } from '../translations';

/**
 * The home page: the first agent's chat, or, with no agent yet, the way to create one (its
 * chat opens once created).
 */
export function HomePage() {
  const t = useMessages().agents;
  const navigate = useNavigate();
  const agents = useAgents();
  const [creating, setCreating] = useState(false);

  if (agents.data?.[0]) return <Navigate to={agentPath(agents.data[0].id)} replace />;
  if (agents.isError) {
    return (
      <Panel className="flex-1">
        <Stack className="p-(--frame-gutter)">
          <ErrorAlert title={t.loadFailed} error={agents.error} />
        </Stack>
      </Panel>
    );
  }
  return (
    <Panel className="flex-1">
      {agents.data ? (
        <EmptyState
          variant="plain"
          className="h-full"
          icon={<RobotIcon />}
          title={t.emptyTitle}
          description={t.emptyDescription}
          action={<Button onClick={() => setCreating(true)}>{t.new}</Button>}
        />
      ) : (
        <Stack className="p-(--frame-gutter)">
          <Skeleton className="h-24 rounded-lg" />
        </Stack>
      )}
      <AgentDialog
        open={creating}
        onOpenChange={setCreating}
        onSaved={(agent) => navigate(agentPath(agent.id))}
      />
    </Panel>
  );
}
