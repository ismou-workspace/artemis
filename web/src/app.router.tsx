import type { RouteObject } from 'react-router';
import { ARTEMIS_WEB_PATHS } from './app.paths';
import { ArtemisLayout } from './features/layout/artemis-layout';
import { SettingsLayout } from './features/settings/settings-layout';
import { AdminSettingsPage } from './pages/admin-settings.page';
import { ConversationPage } from './pages/conversation.page';
import { EmbedPage } from './pages/embed.page';
import { EmbedSignedInPage } from './pages/embed-signed-in.page';
import { ErrorPage } from './pages/error.page';
import { MemorySettingsPage } from './pages/memory-settings.page';
import { NewConversationPage } from './pages/new-conversation.page';
import { ProjectPage } from './pages/project.page';
import { SettingsPage } from './pages/settings.page';
import { SkillsSettingsPage } from './pages/skills-settings.page';

export const appRoutes: RouteObject[] = [
  // The embed, framed by other apps' docks: no sidebar, no projects.
  { path: ARTEMIS_WEB_PATHS.embed, Component: EmbedPage, ErrorBoundary: ErrorPage },
  { path: ARTEMIS_WEB_PATHS.embedSignedIn, Component: EmbedSignedInPage },
  {
    Component: ArtemisLayout,
    ErrorBoundary: ErrorPage,
    children: [
      { path: ARTEMIS_WEB_PATHS.home, Component: NewConversationPage },
      { path: ARTEMIS_WEB_PATHS.conversation, Component: ConversationPage },
      { path: ARTEMIS_WEB_PATHS.project, Component: ProjectPage },
      {
        path: ARTEMIS_WEB_PATHS.settings,
        Component: SettingsLayout,
        children: [
          { index: true, Component: SettingsPage },
          { path: ARTEMIS_WEB_PATHS.memorySettings, Component: MemorySettingsPage },
          { path: ARTEMIS_WEB_PATHS.skillsSettings, Component: SkillsSettingsPage },
          { path: ARTEMIS_WEB_PATHS.adminSettings, Component: AdminSettingsPage },
        ],
      },
    ],
  },
];
