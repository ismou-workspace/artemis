import './styles.css';
import { assistantHostColor, PlatformProvider } from '@ismou-workspace/app-react';
import { appBasePath, createQueryClient } from '@ismou-workspace/web-kit';
import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { ARTEMIS_WEB_PATHS } from './app.paths';
import { appRoutes } from './app.router';
import { EmbedSignedOut } from './features/embed/embed-signed-out';

const queryClient = createQueryClient();
// Under the app's base path when a gateway serves it on a shared host.
const router = createBrowserRouter(appRoutes, { basename: appBasePath() || undefined });
// The embed, framed by another app, can't send the browser to sign in: the core's pages refuse
// to be framed. It signs in by popup, which comes back to a page closing itself; signed out, it
// shows one line where its composer would be.
const embedPath = `${appBasePath()}${ARTEMIS_WEB_PATHS.embed}`;
const embedded = window.location.pathname === embedPath;
const signIn = embedded
  ? {
      kind: 'popup' as const,
      returnPath: `${appBasePath()}${ARTEMIS_WEB_PATHS.embedSignedIn}`,
      signedOut: (connect: () => void) => <EmbedSignedOut connect={connect} />,
    }
  : undefined;
// Framed, only what the embed draws shows: the app around it is seen through, in its colour.
if (embedded) {
  document.documentElement.dataset.frame = 'transparent';
  const color = assistantHostColor();
  if (color) document.documentElement.dataset.primary = color;
}
const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Missing #root element.');

createRoot(rootElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <PlatformProvider signIn={signIn}>
        <RouterProvider router={router} />
      </PlatformProvider>
    </QueryClientProvider>
  </StrictMode>,
);
