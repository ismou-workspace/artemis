import { useAppSession } from '@ismou-workspace/app-react';
import { Button, Stack, Text } from '@ismou-workspace/ui';
import type * as React from 'react';
import { Link } from 'react-router';
import { ARTEMIS_WEB_PATHS } from '../../app.paths';
import { useMessages } from '../../translations';

export interface ChatIntroProps {
  canSend: boolean;
  /** The one who answers, large: the agent's mascot. */
  mascot: React.ReactNode;
}

/**
 * Before the first message: who answers (its mascot), and why it can't answer yet when it can't.
 */
export function ChatIntro({ canSend, mascot }: ChatIntroProps) {
  const t = useMessages().chat.intro;
  const { administrator } = useAppSession();

  return (
    <Stack gap="md" align="center">
      {mascot}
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
    </Stack>
  );
}
