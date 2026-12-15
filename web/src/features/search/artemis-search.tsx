import { useAppSession } from '@ismou-workspace/app-react';
import type {
  Agent,
  ConversationSummary,
  MessageResult,
  SearchKind,
  SearchResults,
} from '@ismou-workspace/artemis-contracts';
import { useSearch } from '@ismou-workspace/artemis-contracts/client';
import { useLocale } from '@ismou-workspace/translations/react';
import {
  EntityAvatar,
  IconMark,
  Mascot,
  SearchPalette,
  type SearchPaletteFilter,
  type SearchPaletteGroup,
  type SearchPaletteItem,
} from '@ismou-workspace/ui';
import {
  ChatCircleIcon,
  ChatsCircleIcon,
  PencilSimpleIcon,
  RobotIcon,
  TrashIcon,
} from '@phosphor-icons/react';
import { useState } from 'react';
import { useMatch, useNavigate } from 'react-router';
import { ARTEMIS_WEB_PATHS, agentPath, conversationPath, messagePath } from '../../app.paths';
import { useMessages } from '../../translations';
import { AgentMascot } from '../agents/agent-mascot';
import { DeleteConversationDialog } from '../conversations/delete-conversation-dialog';
import { RenameConversationDialog } from '../conversations/rename-conversation-dialog';

/** The size of a result's picture, as the palette lays it out (an `IconMark`'s). */
const MEDIA_SIZE = 40;

/** A day in the language spoken: the time for today's. */
function useActivityDate() {
  const locale = useLocale();
  const time = new Intl.DateTimeFormat(locale, { timeStyle: 'short' });
  const day = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
  return (iso: string) => {
    const date = new Date(iso);
    return date.toDateString() === new Date().toDateString() ? time.format(date) : day.format(date);
  };
}

/** Who wrote a message: the person's avatar, the assistant's mascot (Artemis, in its pink). */
function Speaker({ author }: { author: MessageResult['author'] }) {
  const t = useMessages();
  const { account } = useAppSession();
  if (author === 'assistant') {
    return (
      <Mascot
        size={MEDIA_SIZE}
        color="var(--pink)"
        still
        followPointer={false}
        label={t.layout.appName}
      />
    );
  }
  return (
    <EntityAvatar
      name={account.avatar.kind === 'generated' ? account.avatar.seed : account.id}
      imageUrl={account.avatar.kind === 'file' ? account.avatar.url : undefined}
      size={MEDIA_SIZE}
      label={account.name}
    />
  );
}

function groupOf<Kind extends SearchKind>(results: SearchResults | undefined, kind: Kind) {
  return results?.groups.find(
    (group): group is Extract<SearchResults['groups'][number], { kind: Kind }> =>
      group.kind === kind,
  );
}

/** What the search's actions opened: a conversation to rename, or to delete. */
type Opened = { action: 'rename' | 'delete'; conversation: ConversationSummary } | undefined;

/**
 * Search across the account, from the sidebar: its agents (by their name), its Artemis
 * conversations (by their title, renamed or deleted from their row) and their messages. With no
 * query, the agents and the latest conversations. An agent opens its chat, a conversation its
 * page, a message its conversation at that message.
 */
export function ArtemisSearch() {
  const t = useMessages();
  const navigate = useNavigate();
  const activityDate = useActivityDate();
  const openConversationId = useMatch(ARTEMIS_WEB_PATHS.conversation)?.params.conversationId;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<SearchKind>();
  const [opened, setOpened] = useState<Opened>();
  const searching = query.trim() !== '';
  const { results, settled, loading } = useSearch(query, searching ? filter : undefined, open);
  const data = results.data;

  const agentItem = (agent: Agent): SearchPaletteItem => ({
    id: agent.id,
    title: agent.name,
    media: <AgentMascot look={agent} size={MEDIA_SIZE} thinking={agent.running} />,
    details: [activityDate(agent.updatedAt)],
    onSelect: () => navigate(agentPath(agent.id)),
  });

  const conversationItem = (conversation: ConversationSummary): SearchPaletteItem => ({
    id: conversation.id,
    title: conversation.title ?? t.conversations.untitled,
    media: (
      <IconMark>
        <ChatCircleIcon />
      </IconMark>
    ),
    details: [activityDate(conversation.updatedAt)],
    onSelect: () => navigate(conversationPath(conversation.id)),
    actions: [
      {
        id: 'rename',
        label: t.common.rename,
        icon: <PencilSimpleIcon />,
        onSelect: () => setOpened({ action: 'rename', conversation }),
      },
      {
        id: 'delete',
        label: t.common.delete,
        icon: <TrashIcon />,
        destructive: true,
        onSelect: () => setOpened({ action: 'delete', conversation }),
      },
    ],
  });

  const messageItem = (message: MessageResult): SearchPaletteItem => ({
    id: message.id,
    title: message.conversation.title ?? t.conversations.untitled,
    media: <Speaker author={message.author} />,
    details: [message.excerpt, activityDate(message.createdAt)],
    onSelect: () => navigate(messagePath(message.conversation.id, message.id)),
  });

  const agents = groupOf(data, 'agents');
  const conversations = groupOf(data, 'conversations');
  const messages = groupOf(data, 'messages');
  let groups: SearchPaletteGroup[];
  let filters: SearchPaletteFilter[] | undefined;
  if (settled === '') {
    groups = [
      {
        id: 'agents',
        label: t.search.agents,
        items: (agents?.items ?? []).map(agentItem),
      },
      {
        id: 'recent',
        label: t.search.recent,
        items: (conversations?.items ?? []).map(conversationItem),
      },
    ];
  } else {
    groups = [
      {
        id: 'agents',
        label: t.search.agents,
        items: (agents?.items ?? []).map(agentItem),
      },
      {
        id: 'conversations',
        label: t.search.conversations,
        items: (conversations?.items ?? []).map(conversationItem),
      },
      {
        id: 'messages',
        label: t.search.messages,
        items: (messages?.items ?? []).map(messageItem),
      },
    ];
    filters = [
      { id: 'agents', label: t.search.agents, icon: <RobotIcon />, count: agents?.total },
      {
        id: 'conversations',
        label: t.search.conversations,
        icon: <ChatsCircleIcon />,
        count: conversations?.total,
      },
      {
        id: 'messages',
        label: t.search.messages,
        icon: <ChatCircleIcon />,
        count: messages?.total,
      },
    ];
  }

  const close = (next: boolean) => {
    if (!next) setOpened(undefined);
  };

  return (
    <>
      <SearchPalette
        query={query}
        onQueryChange={setQuery}
        placeholder={t.search.placeholder}
        groups={groups}
        filters={filters}
        filter={filter}
        onFilterChange={(next) => setFilter(next as SearchKind | undefined)}
        loading={loading}
        failed={results.isError}
        onOpenChange={setOpen}
        primary="pink"
      />
      {opened?.action === 'rename' && (
        <RenameConversationDialog open conversation={opened.conversation} onOpenChange={close} />
      )}
      {opened?.action === 'delete' && (
        <DeleteConversationDialog
          open
          conversation={opened.conversation}
          onOpenChange={close}
          onDeleted={() => {
            if (opened.conversation.id === openConversationId) navigate(ARTEMIS_WEB_PATHS.home);
          }}
        />
      )}
    </>
  );
}
