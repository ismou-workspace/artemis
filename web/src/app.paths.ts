import { fillPath } from '@ismou-workspace/contracts';

/** Pages of Artemis's web client. */
export const ARTEMIS_WEB_PATHS = {
  /** A new conversation: its first message starts it. */
  home: '/',
  /** One conversation, the version shown. */
  conversation: '/conversations/:conversationId',
  /** The account's preferences and memory; the outside services for administrators. */
  settings: '/settings',
} as const;

export const conversationPath = (conversationId: string) =>
  fillPath(ARTEMIS_WEB_PATHS.conversation, { conversationId });
