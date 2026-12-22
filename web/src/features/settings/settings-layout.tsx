import { useAppSession } from '@ismou-workspace/app-react';
import { useCapabilities } from '@ismou-workspace/artemis-contracts/client';
import { PageHeader, Panel, Stack, TabNav, TabNavItem } from '@ismou-workspace/ui';
import { type ReactNode, useState } from 'react';
import { Link, Outlet, useLocation, useMatch } from 'react-router';
import { ARTEMIS_WEB_PATHS } from '../../app.paths';
import { useMessages } from '../../translations';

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
 * Artemis's settings, in tabs: the account's own (its preferences, memory, skills) apart from what
 * administrators of the platform's apps set for everyone.
 */
export function SettingsLayout() {
  const t = useMessages().settings;
  const { administrator } = useAppSession();
  // Memory and skills live on the person's computer: without computers, there are none.
  const computer = useCapabilities().data?.sandbox ?? false;
  // The tabs in their order: a tab to the right of the one shown enters from the right, one to its
  // left from the left. The tab bar itself stays still.
  const order = [
    ARTEMIS_WEB_PATHS.memorySettings,
    ARTEMIS_WEB_PATHS.skillsSettings,
    ARTEMIS_WEB_PATHS.dangerSettings,
    ARTEMIS_WEB_PATHS.adminSettings,
  ];
  const { pathname } = useLocation();
  const [shown, setShown] = useState({ path: pathname, forward: true });
  if (shown.path !== pathname) {
    const from = order.findIndex((tab) => shown.path.startsWith(tab));
    const to = order.findIndex((tab) => pathname.startsWith(tab));
    setShown({ path: pathname, forward: to >= from });
  }

  return (
    <Panel scroll className="flex-1">
      <Stack gap="xl" className="max-w-3xl px-(--frame-gutter) pt-8 pb-16">
        <Stack gap="lg">
          <PageHeader title={t.title} description={t.description} />
          <TabNav label={t.title}>
            {computer && (
              <>
                <SettingsTab to={ARTEMIS_WEB_PATHS.memorySettings}>{t.tabs.memory}</SettingsTab>
                <SettingsTab to={ARTEMIS_WEB_PATHS.skillsSettings}>{t.tabs.skills}</SettingsTab>
              </>
            )}
            <SettingsTab to={ARTEMIS_WEB_PATHS.dangerSettings}>{t.tabs.danger}</SettingsTab>
            {administrator && (
              <SettingsTab to={ARTEMIS_WEB_PATHS.adminSettings}>
                {t.tabs.administration}
              </SettingsTab>
            )}
          </TabNav>
        </Stack>
        <div
          key={shown.path}
          className={
            shown.forward ? 'motion-safe:animate-tab-forward' : 'motion-safe:animate-tab-back'
          }
        >
          <Outlet />
        </div>
      </Stack>
    </Panel>
  );
}
