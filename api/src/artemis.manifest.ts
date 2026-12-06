import type { AppManifestDeclaration } from '@ismou-workspace/contracts';

export const artemisManifest: AppManifestDeclaration = {
  id: 'artemis',
  name: 'Artemis',
  description:
    'An assistant to talk with: it searches the web, runs code, makes files and pictures, and remembers you.',
  // Signing in needs the account (its name, its language). Conversations are Artemis's own: each
  // account's, never shared, so they are no entities and need no other permission.
  permissions: ['account:read'],
  types: [],
};
