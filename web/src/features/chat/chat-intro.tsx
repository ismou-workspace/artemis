import { useAppSession } from '@ismou-workspace/app-react';
import { Button, Mascot, Text } from '@ismou-workspace/ui';
import { Link } from 'react-router';
import { ARTEMIS_WEB_PATHS } from '../../app.paths';
import { useMessages } from '../../translations';

/** The mascot's eyes, green as in Artemis's icon. */
export const MASCOT_EYES = 'var(--green)';

/** Before the first message: Artemis's mascot, and a welcome or why it can't answer yet. */
export function ChatIntro({ canSend }: { canSend: boolean }) {
  const t = useMessages().chat.intro;
  const { account, administrator } = useAppSession();

  return (
    <>
      <Mascot size={96} eyeColor={MASCOT_EYES} label={t.mascot} />
      <Text strong asChild>
        <h2>{canSend ? t.title(account.name) : t.unavailableTitle}</h2>
      </Text>
      <Text muted>
        {canSend ? t.description : administrator ? t.unavailableForAdministrators : t.unavailable}
      </Text>
      {!canSend && administrator && (
        <Button asChild variant="outline">
          <Link to={ARTEMIS_WEB_PATHS.settings}>{t.setUp}</Link>
        </Button>
      )}
    </>
  );
}
