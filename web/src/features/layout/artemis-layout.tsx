import { AppAccountMenu, useLauncherApps } from '@ismou-workspace/app-react';
import { AppFrame, ArtemisAppIcon } from '@ismou-workspace/ui';
import { Link, Outlet } from 'react-router';
import { ARTEMIS_WEB_PATHS } from '../../app.paths';
import { useMessages } from '../../translations';
import { ArtemisSearch } from '../search/artemis-search';
import { ConversationNavigation } from './conversation-navigation';

/** Artemis's frame: the search and the conversations in the sidebar, each page in its panel. */
export function ArtemisLayout() {
  const t = useMessages().layout;
  const apps = useLauncherApps();
  return (
    <AppFrame
      appIcon={<ArtemisAppIcon />}
      appName={t.appName}
      apps={apps}
      brandLink={<Link to={ARTEMIS_WEB_PATHS.home} />}
      search={<ArtemisSearch />}
      navigation={<ConversationNavigation />}
      account={<AppAccountMenu />}
      layout="panels"
    >
      <Outlet />
    </AppFrame>
  );
}
