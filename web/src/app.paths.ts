import { fillPath } from '@ismou-workspace/contracts';

/** Pages of Artemis's web client. */
export const ARTEMIS_WEB_PATHS = {
  /** The account's main conversation: Artemis's chat, the one its panel writes in. */
  home: '/',
  /** A side conversation, the version shown: an id not held yet is a side chat not started. */
  conversation: '/conversations/:conversationId',
  /** The settings: the account's preferences. */
  settings: '/settings',
  /** The settings: what Artemis remembers about the account. */
  memorySettings: '/settings/memory',
  /** The settings: the account's locally stored skills. */
  skillsSettings: '/settings/skills',
  /** The settings: what can't be undone (every conversation deleted, the memory forgotten). */
  dangerSettings: '/settings/danger',
  /** The settings: the outside services, for administrators of the platform's apps. */
  adminSettings: '/settings/admin',
  /** Artemis as the platform's assistant, framed by every app's dock (`assistant.embed`). */
  embed: '/embed',
  /** Where the embed's sign-in popup comes back to: it closes itself. */
  embedSignedIn: '/embed/signed-in',
} as const;

export const conversationPath = (conversationId: string) =>
  fillPath(ARTEMIS_WEB_PATHS.conversation, { conversationId });

/** The search parameter of a conversation's page naming the message to show, scrolled to. */
export const MESSAGE_SEARCH_PARAM = 'message';

/** A conversation, at one of its messages (on its version, shown if another was). */
export const messagePath = (conversationId: string, messageId: string) =>
  `${conversationPath(conversationId)}?${new URLSearchParams({ [MESSAGE_SEARCH_PARAM]: messageId })}`;
