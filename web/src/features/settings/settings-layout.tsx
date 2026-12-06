import { useAppSession } from '@ismou-workspace/app-react';
import { PageHeader, Panel, Stack, TabNav, TabNavItem } from '@ismou-workspace/ui';
import type { ReactNode } from 'react';
import { Link, Outlet, useMatch } from 'react-router';
import { ARTEMIS_WEB_PATHS } from '../../app.paths';
import { useMessages } from '../../translations';
import { useCapabilities } from './use-capabilities';

/** One tab of the settings: a link, shown as the current one on its own page. */
function SettingsTab({ to, children }: { to: string; children: ReactNode }) {
  const active = useMatch(to) !== null;
  return (
    <TabNavItem asChild active={active}>
      <Link to={to}>{children}</Link>
    </TabNavItem>
  );
}

/**
 * Artemis's settings, in tabs: the account's own (its preferences, its memory) apart from what
 * administrators of the platform's apps set for everyone.
 */
export function SettingsLayout() {
  const t = useMessages().settings;
  const { administrator } = useAppSession();
  const memory = useCapabilities().data?.memory ?? false;

  return (
    <Panel scroll className="flex-1">
      <Stack gap="xl" className="max-w-3xl px-(--frame-gutter) pt-8 pb-16">
        <Stack gap="lg">
          <PageHeader title={t.title} description={t.description} />
          <TabNav label={t.title}>
            <SettingsTab to={ARTEMIS_WEB_PATHS.settings}>{t.tabs.general}</SettingsTab>
            {memory && (
              <SettingsTab to={ARTEMIS_WEB_PATHS.memorySettings}>{t.tabs.memory}</SettingsTab>
            )}
            {administrator && (
              <SettingsTab to={ARTEMIS_WEB_PATHS.adminSettings}>
                {t.tabs.administration}
              </SettingsTab>
            )}
          </TabNav>
        </Stack>
        <Outlet />
      </Stack>
    </Panel>
  );
}
