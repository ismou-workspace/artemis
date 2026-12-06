import { AppAccountMenu, AppLauncher } from '@ismou-workspace/app-react';
import { AppFrame, ArtemisAppIcon } from '@ismou-workspace/ui';
import { Link, Outlet } from 'react-router';
import { ARTEMIS_WEB_PATHS } from '../../app.paths';
import { useMessages } from '../../translations';
import { ConversationNavigation } from './conversation-navigation';

/** Artemis's frame: the conversations in the sidebar, each page in its panel. */
export function ArtemisLayout() {
  const t = useMessages().layout;
  return (
    <AppFrame
      appIcon={<ArtemisAppIcon />}
      appName={t.appName}
      brandLink={<Link to={ARTEMIS_WEB_PATHS.home} />}
      navigation={<ConversationNavigation />}
      actions={<AppLauncher />}
      account={<AppAccountMenu />}
      layout="panels"
    >
      <Outlet />
    </AppFrame>
  );
}
