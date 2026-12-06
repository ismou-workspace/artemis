import type { RouteObject } from 'react-router';
import { ARTEMIS_WEB_PATHS } from './app.paths';
import { ArtemisLayout } from './features/layout/artemis-layout';
import { ConversationPage } from './pages/conversation.page';
import { ErrorPage } from './pages/error.page';
import { NewConversationPage } from './pages/new-conversation.page';
import { SettingsPage } from './pages/settings.page';

export const appRoutes: RouteObject[] = [
  {
    Component: ArtemisLayout,
    ErrorBoundary: ErrorPage,
    children: [
      { path: ARTEMIS_WEB_PATHS.home, Component: NewConversationPage },
      { path: ARTEMIS_WEB_PATHS.conversation, Component: ConversationPage },
      { path: ARTEMIS_WEB_PATHS.settings, Component: SettingsPage },
    ],
  },
];
