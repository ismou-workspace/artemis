import { AppAccountMenu, useLauncherApps } from '@ismou-workspace/app-react';
import { useCapabilities } from '@ismou-workspace/artemis-contracts/client';
import {
  AppFrame,
  ArtemisAppIcon,
  ASSISTANT_DOCK_SHORTCUT,
  AssistantFab,
  isModShortcut,
  SidebarNav,
  SidebarNavItem,
} from '@ismou-workspace/ui';
import { GearSixIcon } from '@phosphor-icons/react';
import { useCallback, useEffect, useState } from 'react';
import { Link, Outlet, useLocation, useMatch, useNavigationType } from 'react-router';
import { ARTEMIS_WEB_PATHS } from '../../app.paths';
import { useMessages } from '../../translations';
import { ArtemisPanel } from '../assistant/artemis-panel';
import { ArtemisSearch } from '../search/artemis-search';
import { ChatsNavigation } from './chats-navigation';

/**
 * Artemis's frame: the search and the chats in the sidebar, each page in its panel. Artemis, the
 * platform's assistant, floats over every page: its button, and its panel (⌘J / Ctrl J opens it).
 */
export function ArtemisLayout() {
  const t = useMessages();
  const apps = useLauncherApps();
  const canSend = useCapabilities().data?.assistant ?? true;
  const settings = useMatch({ path: ARTEMIS_WEB_PATHS.settings, end: false }) !== null;
  // A page entered by a link comes from the right, one reached by the history's back from the left.
  const { pathname } = useLocation();
  const navigation = useNavigationType();
  // Artemis's colour, on the document: its pages, and the platform's assistant over every page.
  useEffect(() => {
    document.documentElement.dataset.primary = 'pink';
  }, []);
  const [open, setOpen] = useState(false);
  // The button is shown once the panel has closed into it (its mascot has flown back): not before.
  const [buttonShown, setButtonShown] = useState(true);
  // Artemis is writing an answer, the panel open or not: its button and its entry think.
  const [thinking, setThinking] = useState(false);
  // Each opening puts the focus in the panel's composer.
  const [focusRequest, setFocusRequest] = useState(0);
  const openPanel = useCallback(() => {
    setFocusRequest((count) => count + 1);
    setButtonShown(false);
    setOpen(true);
  }, []);
  const closePanel = useCallback(() => setOpen(false), []);
  const panelExited = useCallback(() => setButtonShown(true), []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isModShortcut(event, ASSISTANT_DOCK_SHORTCUT)) return;
      event.preventDefault();
      openPanel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openPanel]);

  return (
    <>
      <AppFrame
        appIcon={<ArtemisAppIcon />}
        appName={t.layout.appName}
        apps={apps}
        brandLink={<Link to={ARTEMIS_WEB_PATHS.home} />}
        search={<ArtemisSearch />}
        navigation={<ChatsNavigation artemisThinking={thinking} />}
        sidebarFooter={
          <SidebarNav label={t.layout.settings}>
            <SidebarNavItem asChild active={settings} icon={<GearSixIcon />}>
              <Link to={ARTEMIS_WEB_PATHS.settings}>{t.layout.settings}</Link>
            </SidebarNavItem>
          </SidebarNav>
        }
        account={<AppAccountMenu />}
        // The settings' tabs share one page: switching tab moves only the content, not the tab bar.
        pageKey={settings ? ARTEMIS_WEB_PATHS.settings : pathname}
        pageDirection={navigation === 'POP' ? 'back' : 'forward'}
        layout="panels"
      >
        <Outlet />
      </AppFrame>
      {buttonShown && (
        <AssistantFab label={t.layout.askArtemis} thinking={thinking} onClick={openPanel} />
      )}
      <ArtemisPanel
        open={open}
        onClose={closePanel}
        onExited={panelExited}
        focusRequest={focusRequest}
        canSend={canSend}
        onBusyChange={setThinking}
      />
    </>
  );
}
