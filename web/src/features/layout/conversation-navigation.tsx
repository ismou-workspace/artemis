import type { ConversationSummary } from '@ismou-workspace/artemis-contracts';
import {
  EntityMenu,
  type EntityMenuAction,
  EntityMenuButton,
  SidebarNav,
  SidebarNavItem,
  SidebarNavNote,
  SidebarNavSection,
} from '@ismou-workspace/ui';
import {
  ChatCircleIcon,
  GearSixIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon,
} from '@phosphor-icons/react';
import { useState } from 'react';
import { Link, useMatch, useNavigate } from 'react-router';
import { ARTEMIS_WEB_PATHS, conversationPath } from '../../app.paths';
import { useMessages } from '../../translations';
import { DeleteConversationDialog } from '../conversations/delete-conversation-dialog';
import { RenameConversationDialog } from '../conversations/rename-conversation-dialog';
import { useConversations } from '../conversations/use-conversations';

/** What the menu of a conversation can open. */
type ConversationAction = 'rename' | 'delete';

interface ConversationItemProps {
  conversation: ConversationSummary;
  active: boolean;
  onAction: (action: ConversationAction) => void;
}

function ConversationItem({ conversation, active, onAction }: ConversationItemProps) {
  const t = useMessages();
  const title = conversation.title ?? t.conversations.untitled;
  const actions: EntityMenuAction[] = [
    {
      id: 'rename',
      label: t.common.rename,
      icon: <PencilSimpleIcon />,
      onSelect: () => onAction('rename'),
    },
    {
      id: 'delete',
      label: t.common.delete,
      icon: <TrashIcon />,
      destructive: true,
      onSelect: () => onAction('delete'),
    },
  ];
  return (
    <EntityMenu label={t.common.actionsFor(title)} actions={actions}>
      <SidebarNavItem asChild active={active} action={<EntityMenuButton size="icon-xs" />}>
        <Link to={conversationPath(conversation.id)}>
          <span className="truncate">{title}</span>
        </Link>
      </SidebarNavItem>
    </EntityMenu>
  );
}

/** The sidebar: a new conversation, the settings, and the account's conversations. */
export function ConversationNavigation() {
  const t = useMessages();
  const navigate = useNavigate();
  const home = useMatch(ARTEMIS_WEB_PATHS.home) !== null;
  const settings = useMatch({ path: ARTEMIS_WEB_PATHS.settings, end: false }) !== null;
  const openId = useMatch(ARTEMIS_WEB_PATHS.conversation)?.params.conversationId;
  const conversations = useConversations().data;
  const [opened, setOpened] = useState<{
    action: ConversationAction;
    conversation: ConversationSummary;
  }>();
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
        <SidebarNavSection label={t.layout.conversations}>
          {conversations?.map((conversation) => (
            <ConversationItem
              key={conversation.id}
              conversation={conversation}
              active={conversation.id === openId}
              onAction={(action) => setOpened({ action, conversation })}
            />
          ))}
          {conversations?.length === 0 && (
            <SidebarNavNote icon={<ChatCircleIcon />}>{t.layout.noConversations}</SidebarNavNote>
          )}
        </SidebarNavSection>
      </SidebarNav>
      {opened && (
        <>
          <RenameConversationDialog
            conversation={opened.conversation}
            open={opened.action === 'rename'}
            onOpenChange={close}
          />
          <DeleteConversationDialog
            conversation={opened.conversation}
            open={opened.action === 'delete'}
            onOpenChange={close}
            onDeleted={() => {
              if (opened.conversation.id === openId) navigate(ARTEMIS_WEB_PATHS.home);
            }}
          />
        </>
      )}
    </>
  );
}
