import { useAppSession } from '@ismou-workspace/app-react';
import type { Project } from '@ismou-workspace/artemis-contracts';
import { Button, ColorDot, Mascot, Text } from '@ismou-workspace/ui';
import { Link } from 'react-router';
import { ARTEMIS_WEB_PATHS } from '../../app.paths';
import { useMessages } from '../../translations';

export interface ChatIntroProps {
  canSend: boolean;
  /** The project the conversation starts in: its name under the mascot. */
  project?: Pick<Project, 'name' | 'color'>;
}

/**
 * Before the first message: Artemis's mascot, the project the conversation starts in, and why it
 * can't answer yet when it can't.
 */
export function ChatIntro({ canSend, project }: ChatIntroProps) {
  const t = useMessages().chat.intro;
  const { administrator } = useAppSession();

  return (
    <>
      <Mascot size={96} label={t.mascot} />
      {project && (
        <Text strong icon={<ColorDot color={project.color} />} asChild>
          <h1>{project.name}</h1>
        </Text>
      )}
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
