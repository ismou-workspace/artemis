import { fillPath } from '@ismou-workspace/contracts';

/** Pages of Artemis's web client. */
export const ARTEMIS_WEB_PATHS = {
  /** A new conversation: its first message starts it. */
  home: '/',
  /** One conversation, the version shown. */
  conversation: '/conversations/:conversationId',
  /** The settings: the account's preferences. */
  settings: '/settings',
  /** The settings: what Artemis remembers about the account. */
  memorySettings: '/settings/memory',
  /** The settings: the outside services, for administrators of the platform's apps. */
  adminSettings: '/settings/admin',
} as const;

export const conversationPath = (conversationId: string) =>
  fillPath(ARTEMIS_WEB_PATHS.conversation, { conversationId });
