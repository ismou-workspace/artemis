import type { ConversationSummary } from '@ismou-workspace/artemis-contracts';
import { useConversations } from '@ismou-workspace/artemis-contracts/client';
import {
  Button,
  EntityMenu,
  type EntityMenuAction,
  EntityMenuButton,
  SidebarNav,
  SidebarNavItem,
  SidebarNavNote,
  SidebarNavSection,
  Spinner,
  UnreadDot,
} from '@ismou-workspace/ui';
import { ChatCircleIcon, PencilSimpleIcon, PlusIcon, TrashIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { Link, useMatch, useNavigate } from 'react-router';
import { ARTEMIS_WEB_PATHS, conversationPath } from '../../app.paths';
import { useMessages } from '../../translations';
import { ArtemisMascot } from '../assistant/artemis-mascot';
import { useAssistantBusy } from '../assistant/assistant-busy';
import { DeleteConversationDialog } from '../conversations/delete-conversation-dialog';
import { RenameConversationDialog } from '../conversations/rename-conversation-dialog';

/** What a menu of the sidebar opened. */
type Opened = { action: 'rename' | 'delete'; conversation: ConversationSummary } | undefined;

interface SideChatItemProps {
  chat: ConversationSummary;
  active: boolean;
  onOpen: (opened: Opened) => void;
}

/**
 * A side chat of the sidebar: its title as text, a spinner while its answer is written, an unread dot
 * once a finished answer is not read yet, and its menu.
 */
function SideChatItem({ chat, active, onOpen }: SideChatItemProps) {
  const t = useMessages();
  const title = chat.title ?? t.conversations.untitled;
  const actions: EntityMenuAction[] = [
    {
      id: 'rename',
      label: t.common.rename,
      icon: <PencilSimpleIcon />,
      onSelect: () => onOpen({ action: 'rename', conversation: chat }),
    },
    {
      id: 'delete',
      label: t.common.delete,
      icon: <TrashIcon />,
      destructive: true,
      onSelect: () => onOpen({ action: 'delete', conversation: chat }),
    },
  ];
  // A running answer shows a spinner; only a finished, unread one gets a dot.
  const status = chat.running
    ? { badge: <Spinner className="size-3.5" />, label: t.chats.running }
    : chat.unread
      ? { badge: <UnreadDot />, label: t.chats.unread }
      : undefined;
  return (
    <EntityMenu label={t.common.actionsFor(title)} actions={actions}>
      <SidebarNavItem
        asChild
        active={active}
        action={<EntityMenuButton size="icon-xs" />}
        badge={status?.badge}
        badgeLabel={status?.label}
      >
        <Link to={conversationPath(chat.id)}>
          <span className="truncate">{title}</span>
        </Link>
      </SidebarNavItem>
    </EntityMenu>
  );
}

/**
 * The sidebar's navigation: Artemis's main chat first, then the account's side chats, each a row of
 * its own, with a `+` for a new one.
 */
export function ChatsNavigation() {
  const t = useMessages();
  // Artemis's entry thinks while an answer is written, in the panel or here.
  const artemisThinking = useAssistantBusy();
  const navigate = useNavigate();
  const onHome = useMatch({ path: ARTEMIS_WEB_PATHS.home, end: true }) !== null;
  const openId = useMatch(ARTEMIS_WEB_PATHS.conversation)?.params.conversationId;
  const conversations = useConversations().data;
  const mainRunning = conversations?.find((chat) => chat.isMain)?.running ?? false;
  const sideChats = conversations?.filter((chat) => !chat.isMain) ?? [];
  const [opened, setOpened] = useState<Opened>();
  const close = (open: boolean) => {
    if (!open) setOpened(undefined);
  };

  return (
    <>
      <SidebarNav label={t.layout.navigation}>
        <SidebarNavSection>
          <SidebarNavItem
            asChild
            active={onHome}
            iconSize="large"
            icon={<ArtemisMascot size={28} thinking={artemisThinking || mainRunning} />}
          >
            <Link to={ARTEMIS_WEB_PATHS.home}>
              <span className="truncate">{t.layout.appName}</span>
            </Link>
          </SidebarNavItem>
        </SidebarNavSection>
        <SidebarNavSection
          label={t.chats.section}
          collapsible
          defaultExpanded={false}
          action={
            <Button
              variant="ghost"
              size="icon-xs"
              className="text-muted-foreground"
              aria-label={t.chats.new}
              title={t.chats.new}
              onClick={() => navigate(conversationPath(crypto.randomUUID()))}
            >
              <PlusIcon />
            </Button>
          }
        >
          {sideChats.map((chat) => (
            <SideChatItem
              key={chat.id}
              chat={chat}
              active={chat.id === openId}
              onOpen={setOpened}
            />
          ))}
          {conversations && sideChats.length === 0 && (
            <SidebarNavNote icon={<ChatCircleIcon />}>{t.chats.none}</SidebarNavNote>
          )}
        </SidebarNavSection>
      </SidebarNav>
      {opened?.action === 'rename' && (
        <RenameConversationDialog open conversation={opened.conversation} onOpenChange={close} />
      )}
      {opened?.action === 'delete' && (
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
