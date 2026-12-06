import { ismouFavicon } from '@ismou-workspace/ui/vite';
import { phosphorIcons } from '@ismou-workspace/ui/vite/phosphor-icons';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/** The Artemis API in development; in production it serves this client itself. */
const ARTEMIS_API_URL = 'http://localhost:4600';

export default defineConfig({
  // Relative asset addresses: the server names the app's base path in `<base>`.
  base: './',
  plugins: [react(), tailwindcss(), ismouFavicon('artemis'), phosphorIcons()],
  server: {
    port: 5179,
    strictPort: true,
    proxy: {
      '/api': ARTEMIS_API_URL,
      '/.well-known': ARTEMIS_API_URL,
    },
  },
});
