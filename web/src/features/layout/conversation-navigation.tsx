import type { ConversationSummary, Project } from '@ismou-workspace/artemis-contracts';
import {
  Button,
  ColorDot,
  EntityMenu,
  type EntityMenuAction,
  EntityMenuButton,
  SidebarNav,
  SidebarNavItem,
  SidebarNavNote,
  SidebarNavSection,
  Spinner,
  toast,
  UnreadDot,
} from '@ismou-workspace/ui';
import {
  ChatCircleIcon,
  FolderMinusIcon,
  FolderSimpleIcon,
  GearSixIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon,
} from '@phosphor-icons/react';
import { useState } from 'react';
import { Link, useMatch, useNavigate } from 'react-router';
import { ARTEMIS_WEB_PATHS, conversationPath, projectPath } from '../../app.paths';
import { useMessages } from '../../translations';
import { DeleteConversationDialog } from '../conversations/delete-conversation-dialog';
import { RenameConversationDialog } from '../conversations/rename-conversation-dialog';
import {
  useConversations,
  useConversationsOnReturn,
  useUpdateConversation,
} from '../conversations/use-conversations';
import { DeleteProjectDialog } from '../projects/delete-project-dialog';
import { ProjectDialog } from '../projects/project-dialog';
import { useProjects } from '../projects/use-projects';

/** What a menu of the sidebar opened. */
type Opened =
  | { action: 'rename-conversation' | 'delete-conversation'; conversation: ConversationSummary }
  | { action: 'edit-project' | 'delete-project'; project: Project }
  | { action: 'new-project' };

interface ConversationItemProps {
  conversation: ConversationSummary;
  projects: readonly Project[];
  active: boolean;
  onOpen: (opened: Opened) => void;
}

function ConversationItem({ conversation, projects, active, onOpen }: ConversationItemProps) {
  const t = useMessages();
  const update = useUpdateConversation();
  const title = conversation.title ?? t.conversations.untitled;
  const move = (projectId: string | null) =>
    update.mutate(
      { conversationId: conversation.id, update: { projectId } },
      {
        onError: (error) =>
          toast.error(t.conversations.moveFailed(title), { description: error.message }),
      },
    );
  const actions: EntityMenuAction[] = [
    {
      id: 'rename',
      label: t.common.rename,
      icon: <PencilSimpleIcon />,
      onSelect: () => onOpen({ action: 'rename-conversation', conversation }),
    },
  ];
  if (projects.length > 0) {
    actions.push({
      id: 'move',
      label: t.conversations.moveToProject,
      icon: <FolderSimpleIcon />,
      choices: projects.map((project) => ({
        id: project.id,
        label: project.name,
        icon: <ColorDot color={project.color} />,
        // Its icon leaves no room for a check mark: the project it is in can't be picked.
        disabled: project.id === conversation.projectId,
        onSelect: () => move(project.id),
      })),
    });
  }
  if (conversation.projectId !== null) {
    actions.push({
      id: 'remove-from-project',
      label: t.conversations.removeFromProject,
      icon: <FolderMinusIcon />,
      onSelect: () => move(null),
    });
  }
  actions.push({
    id: 'delete',
    label: t.common.delete,
    icon: <TrashIcon />,
    destructive: true,
    onSelect: () => onOpen({ action: 'delete-conversation', conversation }),
  });
  // Discreetly: an answer being written, or one that ended unseen.
  const state = conversation.running ? 'running' : conversation.unread ? 'unread' : undefined;
  return (
    <EntityMenu label={t.common.actionsFor(title)} actions={actions}>
      <SidebarNavItem
        asChild
        active={active}
        action={<EntityMenuButton size="icon-xs" />}
        badge={state === 'running' ? <Spinner /> : state === 'unread' ? <UnreadDot /> : undefined}
        badgeLabel={state && t.conversations[state]}
      >
        <Link to={conversationPath(conversation.id)}>
          <span className="truncate">{title}</span>
        </Link>
      </SidebarNavItem>
    </EntityMenu>
  );
}

interface ProjectItemProps {
  project: Project;
  active: boolean;
  onOpen: (opened: Opened) => void;
}

function ProjectItem({ project, active, onOpen }: ProjectItemProps) {
  const t = useMessages();
  const actions: EntityMenuAction[] = [
    {
      id: 'edit',
      label: t.common.edit,
      icon: <PencilSimpleIcon />,
      onSelect: () => onOpen({ action: 'edit-project', project }),
    },
    {
      id: 'delete',
      label: t.common.delete,
      icon: <TrashIcon />,
      destructive: true,
      onSelect: () => onOpen({ action: 'delete-project', project }),
    },
  ];
  return (
    <EntityMenu label={t.common.actionsFor(project.name)} actions={actions}>
      <SidebarNavItem
        asChild
        active={active}
        icon={<ColorDot color={project.color} />}
        action={<EntityMenuButton size="icon-xs" />}
      >
        <Link to={projectPath(project.id)}>
          <span className="truncate">{project.name}</span>
        </Link>
      </SidebarNavItem>
    </EntityMenu>
  );
}

/** The sidebar: a new conversation, the settings, the account's projects and conversations. */
export function ConversationNavigation() {
  const t = useMessages();
  const navigate = useNavigate();
  const home = useMatch(ARTEMIS_WEB_PATHS.home) !== null;
  const settings = useMatch({ path: ARTEMIS_WEB_PATHS.settings, end: false }) !== null;
  const openId = useMatch(ARTEMIS_WEB_PATHS.conversation)?.params.conversationId;
  const openProjectId = useMatch(ARTEMIS_WEB_PATHS.project)?.params.projectId;
  const conversations = useConversations().data;
  useConversationsOnReturn();
  const projects = useProjects().data;
  const [opened, setOpened] = useState<Opened>();
  const close = (open: boolean) => {
    if (!open) setOpened(undefined);
  };

  return (
    <>
      <SidebarNav label={t.layout.navigation}>
        <SidebarNavSection>
          <SidebarNavItem asChild active={home} icon={<PlusIcon />}>
            <Link to={ARTEMIS_WEB_PATHS.home}>{t.layout.newConversation}</Link>
          </SidebarNavItem>
          <SidebarNavItem asChild active={settings} icon={<GearSixIcon />}>
            <Link to={ARTEMIS_WEB_PATHS.settings}>{t.layout.settings}</Link>
          </SidebarNavItem>
        </SidebarNavSection>
        <SidebarNavSection
          label={t.layout.projects}
          action={
            <Button
              variant="ghost"
              size="icon-xs"
              className="text-muted-foreground"
              aria-label={t.layout.newProject}
              title={t.layout.newProject}
              onClick={() => setOpened({ action: 'new-project' })}
            >
              <PlusIcon />
            </Button>
          }
        >
          {projects?.map((project) => (
            <ProjectItem
              key={project.id}
              project={project}
              active={project.id === openProjectId}
              onOpen={setOpened}
            />
          ))}
          {projects?.length === 0 && (
            <SidebarNavNote icon={<FolderSimpleIcon />}>{t.layout.noProjects}</SidebarNavNote>
          )}
        </SidebarNavSection>
        <SidebarNavSection label={t.layout.conversations}>
          {conversations?.map((conversation) => (
            <ConversationItem
              key={conversation.id}
              conversation={conversation}
              projects={projects ?? []}
              active={conversation.id === openId}
              onOpen={setOpened}
            />
          ))}
          {conversations?.length === 0 && (
            <SidebarNavNote icon={<ChatCircleIcon />}>{t.layout.noConversations}</SidebarNavNote>
          )}
        </SidebarNavSection>
      </SidebarNav>
      <ProjectDialog
        open={opened?.action === 'new-project'}
        onOpenChange={close}
        onSaved={(project) => navigate(projectPath(project.id))}
      />
      {opened?.action === 'edit-project' && (
        <ProjectDialog open project={opened.project} onOpenChange={close} />
      )}
      {opened?.action === 'delete-project' && (
        <DeleteProjectDialog
          open
          project={opened.project}
          onOpenChange={close}
          onDeleted={() => {
            if (opened.project.id === openProjectId) navigate(ARTEMIS_WEB_PATHS.home);
          }}
        />
      )}
      {opened?.action === 'rename-conversation' && (
        <RenameConversationDialog open conversation={opened.conversation} onOpenChange={close} />
      )}
      {opened?.action === 'delete-conversation' && (
        <DeleteConversationDialog
          open
          conversation={opened.conversation}
          onOpenChange={close}
          onDeleted={() => {
            if (opened.conversation.id === openId) navigate(ARTEMIS_WEB_PATHS.home);
          }}
        />
      )}
    </>
  );
}
