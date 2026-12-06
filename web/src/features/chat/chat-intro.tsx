import { useAppSession } from '@ismou-workspace/app-react';
import { Button, EmptyState } from '@ismou-workspace/ui';
import { ChatCircleDotsIcon, PlugIcon } from '@phosphor-icons/react';
import { Link } from 'react-router';
import { ARTEMIS_WEB_PATHS } from '../../app.paths';
import { useMessages } from '../../translations';

/** Before the first message: a welcome, or why Artemis can't answer yet. */
export function ChatIntro({ canSend }: { canSend: boolean }) {
  const t = useMessages().chat.intro;
  const { account, administrator } = useAppSession();

  if (!canSend) {
    return (
      <EmptyState
        variant="plain"
        icon={<PlugIcon />}
        title={t.unavailableTitle}
        description={administrator ? t.unavailableForAdministrators : t.unavailable}
        action={
          administrator && (
            <Button asChild variant="outline">
              <Link to={ARTEMIS_WEB_PATHS.settings}>{t.setUp}</Link>
            </Button>
          )
        }
      />
    );
  }
  return (
    <EmptyState
      variant="plain"
      icon={<ChatCircleDotsIcon />}
      title={t.title(account.name)}
      description={t.description}
    />
  );
}
