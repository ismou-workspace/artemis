import { defineConfig } from 'vitest/config';

/**
 * The tests that replace a module (`vi.mock`): one another file already loaded keeps the real one
 * (and a replaced one stays for the files after), so they run isolated, each with its own modules.
 */
const MOCKING = [
  'test/features/assistant/artemis-panel.test.tsx',
  'test/features/chat/assistant-chat-bubbles.test.tsx',
  'test/features/chat/turn-renders.test.tsx',
  'test/features/search/artemis-search.test.tsx',
];

export default defineConfig({
  test: {
    environment: 'jsdom',
    // Past it, a test that waits for something is failing, not slow.
    testTimeout: 15_000,
    pool: 'threads',
    // The platform packages: the design system imports its pictures (SVG files), which Vite
    // resolves and Node does not.
    server: { deps: { inline: [/@ismou-workspace\//] } },
    setupFiles: ['./test/support/setup.ts'],
    projects: [
      {
        extends: true,
        test: {
          name: 'shared',
          // One worker shares the modules (the design system, its icons) between test files:
          // loading them again for each file took most of the time.
          isolate: false,
          exclude: ['**/node_modules/**', ...MOCKING],
        },
      },
      { extends: true, test: { name: 'isolated', isolate: true, include: MOCKING } },
    ],
  },
});
