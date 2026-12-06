import type { ConversationSummary } from '@ismou-workspace/artemis-contracts';
import { useLocale } from '@ismou-workspace/translations/react';
import { RowList, RowListItem, RowMeta, RowTarget, SectionLabel, Stack } from '@ismou-workspace/ui';
import { Link } from 'react-router';
import { conversationPath } from '../../app.paths';
import { useMessages } from '../../translations';

/** A project's conversations, latest first, under the composer of its new conversation. */
export function ProjectConversations({
  conversations,
}: {
  conversations: readonly ConversationSummary[];
}) {
  const t = useMessages();
  const locale = useLocale();
  const day = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
  if (conversations.length === 0) return null;
  return (
    <Stack gap="sm">
      <SectionLabel asChild>
        <h2>{t.projects.conversations}</h2>
      </SectionLabel>
      <RowList aria-label={t.projects.conversations}>
        {conversations.map((conversation) => (
          <RowListItem key={conversation.id}>
            <RowTarget asChild>
              <Link to={conversationPath(conversation.id)}>
                <span className="truncate">{conversation.title ?? t.conversations.untitled}</span>
                <RowMeta>{day.format(new Date(conversation.updatedAt))}</RowMeta>
              </Link>
            </RowTarget>
          </RowListItem>
        ))}
      </RowList>
    </Stack>
  );
}
