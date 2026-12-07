import { useAppSession } from '@ismou-workspace/app-react';
import type {
  ConversationSummary,
  MessageResult,
  SearchKind,
  SearchResults,
} from '@ismou-workspace/artemis-contracts';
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
import { ChatCircleIcon, ChatsCircleIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { conversationPath, messagePath } from '../../app.paths';
import { useMessages } from '../../translations';
import { useProjects } from '../projects/use-projects';
import { useSearch } from './use-search';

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

/** Who wrote a message, as the conversation draws them: the person's avatar, Artemis's mascot. */
function Speaker({ author }: { author: MessageResult['author'] }) {
  const t = useMessages();
  const { account } = useAppSession();
  if (author === 'assistant') {
    return <Mascot size={MEDIA_SIZE} still followPointer={false} label={t.chat.intro.mascot} />;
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

/**
 * Search across Artemis, from the sidebar: the account's conversations (by their title) and
 * their messages; with no query, the latest conversations. A conversation opens; a message opens
 * its conversation at that message.
 */
export function ArtemisSearch() {
  const t = useMessages();
  const navigate = useNavigate();
  const activityDate = useActivityDate();
  const projects = useProjects();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<SearchKind>();
  const searching = query.trim() !== '';
  const { results, settled, loading } = useSearch(query, searching ? filter : undefined, open);
  const data = results.data;

  const projectName = (projectId: string | null) =>
    projectId === null
      ? undefined
      : projects.data?.find((project) => project.id === projectId)?.name;

  const conversationItem = (conversation: ConversationSummary): SearchPaletteItem => {
    const project = projectName(conversation.projectId);
    return {
      id: conversation.id,
      title: conversation.title ?? t.conversations.untitled,
      media: (
        <IconMark>
          <ChatCircleIcon />
        </IconMark>
      ),
      details: [...(project ? [project] : []), activityDate(conversation.updatedAt)],
      onSelect: () => navigate(conversationPath(conversation.id)),
    };
  };

  const messageItem = (message: MessageResult): SearchPaletteItem => ({
    id: message.id,
    title: message.conversation.title ?? t.conversations.untitled,
    media: <Speaker author={message.author} />,
    details: [message.excerpt, activityDate(message.createdAt)],
    onSelect: () => navigate(messagePath(message.conversation.id, message.id)),
  });

  const conversations = groupOf(data, 'conversations');
  const messages = groupOf(data, 'messages');
  let groups: SearchPaletteGroup[] = [];
  let filters: SearchPaletteFilter[] | undefined;
  if (settled === '') {
    groups = [
      {
        id: 'recent',
        label: t.search.recent,
        items: (conversations?.items ?? []).map(conversationItem),
      },
    ];
  } else {
    groups = [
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

  return (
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
    />
  );
}
