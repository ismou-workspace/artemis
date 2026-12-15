import { type Agent, MAX_AGENTS } from '@ismou-workspace/artemis-contracts';
import { useAgents } from '@ismou-workspace/artemis-contracts/client';
import {
  Button,
  EntityMenu,
  type EntityMenuAction,
  EntityMenuButton,
  SidebarNav,
  SidebarNavItem,
  SidebarNavNote,
  SidebarNavSection,
  UnreadDot,
} from '@ismou-workspace/ui';
import { PencilSimpleIcon, PlusIcon, RobotIcon, TrashIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { Link, useMatch, useNavigate } from 'react-router';
import { ARTEMIS_WEB_PATHS, agentPath } from '../../app.paths';
import { useMessages } from '../../translations';
import { ArtemisMascot } from '../assistant/artemis-mascot';
import { AgentDialog } from './agent-dialog';
import { AgentMascot } from './agent-mascot';
import { DeleteAgentDialog } from './delete-agent-dialog';

/** What a menu of the sidebar opened. */
type Opened = { action: 'new' } | { action: 'edit' | 'delete'; agent: Agent };

interface AgentItemProps {
  agent: Agent;
  active: boolean;
  onOpen: (opened: Opened) => void;
}

/** An agent of the sidebar: its live mascot, its name, what it is doing, and its menu. */
function AgentItem({ agent, active, onOpen }: AgentItemProps) {
  const t = useMessages();
  const actions: EntityMenuAction[] = [
    {
      id: 'edit',
      label: t.common.edit,
      icon: <PencilSimpleIcon />,
      onSelect: () => onOpen({ action: 'edit', agent }),
    },
    {
      id: 'delete',
      label: t.common.delete,
      icon: <TrashIcon />,
      destructive: true,
      onSelect: () => onOpen({ action: 'delete', agent }),
    },
  ];
  // Discreetly: an answer being written, or one that ended unseen.
  // Running, the mascot thinks: that is the signal. Only a finished, unread answer gets a dot.
  const unread = !agent.running && agent.unread;
  return (
    <EntityMenu label={t.common.actionsFor(agent.name)} actions={actions}>
      <SidebarNavItem
        asChild
        active={active}
        iconSize="large"
        icon={<AgentMascot look={agent} size={28} thinking={agent.running} />}
        action={<EntityMenuButton size="icon-xs" />}
        badge={unread ? <UnreadDot /> : undefined}
        badgeLabel={unread ? t.agents.unread : undefined}
      >
        <Link to={agentPath(agent.id)}>
          <span className="truncate">{agent.name}</span>
        </Link>
      </SidebarNavItem>
    </EntityMenu>
  );
}

interface ArtemisItemProps {
  /** An Artemis conversation is shown: Artemis's own entry is the selected one. */
  active: boolean;
  /** Artemis is writing an answer, the panel open or not. */
  thinking: boolean;
  onOpen: () => void;
}

/**
 * Artemis itself, the first row of the agents: not editable nor removable, it opens Artemis's
 * panel, as the button floating over the page does.
 */
function ArtemisItem({ active, thinking, onOpen }: ArtemisItemProps) {
  const t = useMessages();
  return (
    <SidebarNavItem
      asChild
      active={active}
      iconSize="large"
      icon={<ArtemisMascot size={28} thinking={thinking} />}
    >
      <button type="button" onClick={onOpen} data-slot="artemis-nav-item">
        <span className="truncate">{t.layout.appName}</span>
      </button>
    </SidebarNavItem>
  );
}

export interface AgentsNavigationProps {
  /** Artemis is writing an answer: its entry thinks. */
  artemisThinking: boolean;
  /** Opens Artemis's panel. */
  onOpenArtemis: () => void;
}

/** The sidebar's navigation: Artemis, then the account's agents, each one a row of its own. */
export function AgentsNavigation({ artemisThinking, onOpenArtemis }: AgentsNavigationProps) {
  const t = useMessages();
  const navigate = useNavigate();
  const openId = useMatch(ARTEMIS_WEB_PATHS.agent)?.params.agentId;
  // Artemis's own conversations (the search history's) keep its entry selected.
  const artemisConversation = useMatch({ path: ARTEMIS_WEB_PATHS.conversation }) !== null;
  const agents = useAgents().data;
  const [opened, setOpened] = useState<Opened>();
  const full = (agents?.length ?? 0) >= MAX_AGENTS;
  const close = (open: boolean) => {
    if (!open) setOpened(undefined);
  };

  return (
    <>
      <SidebarNav label={t.layout.navigation}>
        <SidebarNavSection>
          <ArtemisItem
            active={artemisConversation}
            thinking={artemisThinking}
            onOpen={onOpenArtemis}
          />
        </SidebarNavSection>
        <SidebarNavSection
          label={t.agents.section}
          action={
            <Button
              variant="ghost"
              size="icon-xs"
              className="text-muted-foreground"
              aria-label={t.agents.new}
              title={full ? t.agents.full(MAX_AGENTS) : t.agents.new}
              disabled={full}
              onClick={() => setOpened({ action: 'new' })}
            >
              <PlusIcon />
            </Button>
          }
        >
          {agents?.map((agent) => (
            <AgentItem
              key={agent.id}
              agent={agent}
              active={agent.id === openId}
              onOpen={setOpened}
            />
          ))}
          {agents?.length === 0 && (
            <SidebarNavNote icon={<RobotIcon />}>{t.agents.none}</SidebarNavNote>
          )}
        </SidebarNavSection>
      </SidebarNav>
      <AgentDialog
        open={opened?.action === 'new'}
        onOpenChange={close}
        onSaved={(agent) => navigate(agentPath(agent.id))}
      />
      {opened?.action === 'edit' && <AgentDialog open agent={opened.agent} onOpenChange={close} />}
      {opened?.action === 'delete' && (
        <DeleteAgentDialog
          open
          agent={opened.agent}
          onOpenChange={close}
          onDeleted={() => {
            if (opened.agent.id === openId) navigate(ARTEMIS_WEB_PATHS.home);
          }}
        />
      )}
    </>
  );
}
