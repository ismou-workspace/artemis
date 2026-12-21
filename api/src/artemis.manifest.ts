import type { AppManifestDeclaration } from '@ismou-workspace/contracts';

/** The assistant's page, framed by the apps' docks, and the page its sign-in returns to. */
export const EMBED_PATH = '/embed';
export const EMBED_SIGNED_IN_PATH = '/embed/signed-in';
export const EMBED_PATHS = [EMBED_PATH, EMBED_SIGNED_IN_PATH] as const;

export const artemisManifest: AppManifestDeclaration = {
  id: 'artemis',
  name: 'Artemis',
  description:
    "An assistant to talk with: it searches the web, runs code, draws pictures, reads and changes your workspace's data, and remembers you. Its main chat and side chats keep your conversations.",
  // Signing in needs the account (its name, its language). Conversations are Artemis's own: each
  // account's, never shared, so they are no entities. As the assistant, Artemis reads and changes
  // the person's entities of every type (a change allowed by the person first when it asks), and sends emails (`*:send`, always allowed first), and
  // its page shows in every app's dock.
  permissions: ['account:read', '*:read', '*:write', '*:send'],
  types: [],
  assistant: { embed: EMBED_PATH },
};
