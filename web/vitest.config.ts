import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    // Past it, a test that waits for something is failing, not slow.
    testTimeout: 15_000,
    // One worker shares the modules (the design system, its icons) between test files: loading them
    // again for each file took most of the time.
    pool: 'threads',
    isolate: false,
    // The platform packages: the design system imports its pictures (SVG files), which Vite
    // resolves and Node does not.
    server: { deps: { inline: [/@ismou-workspace\//] } },
    setupFiles: ['./test/support/setup.ts'],
  },
});
