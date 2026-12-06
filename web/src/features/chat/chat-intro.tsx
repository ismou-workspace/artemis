import { useAppSession } from '@ismou-workspace/app-react';
import { Button, Mascot, Text } from '@ismou-workspace/ui';
import { Link } from 'react-router';
import { ARTEMIS_WEB_PATHS } from '../../app.paths';
import { useMessages } from '../../translations';

/** Before the first message: Artemis's mascot, and why it can't answer yet when it can't. */
export function ChatIntro({ canSend }: { canSend: boolean }) {
  const t = useMessages().chat.intro;
  const { administrator } = useAppSession();

  return (
    <>
      <Mascot size={96} label={t.mascot} />
      {!canSend && (
        <>
          <Text muted>{administrator ? t.unavailableForAdministrators : t.unavailable}</Text>
          {administrator && (
            <Button asChild variant="outline">
              <Link to={ARTEMIS_WEB_PATHS.adminSettings}>{t.setUp}</Link>
            </Button>
          )}
        </>
      )}
    </>
  );
}
