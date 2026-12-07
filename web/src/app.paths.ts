import { fillPath } from '@ismou-workspace/contracts';

/** Pages of Artemis's web client. */
export const ARTEMIS_WEB_PATHS = {
  /** A new conversation: its first message starts it. */
  home: '/',
  /** One conversation, the version shown. */
  conversation: '/conversations/:conversationId',
  /** A new conversation in a project, over the project's conversations and files. */
  project: '/projects/:projectId',
  /** The settings: the account's preferences. */
  settings: '/settings',
  /** The settings: what Artemis remembers about the account. */
  memorySettings: '/settings/memory',
  /** The settings: the account's own skills, and Anthropic's. */
  skillsSettings: '/settings/skills',
  /** The settings: the outside services, for administrators of the platform's apps. */
  adminSettings: '/settings/admin',
  /** Artemis as the platform's assistant, framed by every app's dock (`assistant.embed`). */
  embed: '/embed',
  /** Where the embed's sign-in popup comes back to: it closes itself. */
  embedSignedIn: '/embed/signed-in',
} as const;

export const conversationPath = (conversationId: string) =>
  fillPath(ARTEMIS_WEB_PATHS.conversation, { conversationId });

export const projectPath = (projectId: string) =>
  fillPath(ARTEMIS_WEB_PATHS.project, { projectId });

/** The search parameter of a conversation's page naming the message to show, scrolled to. */
export const MESSAGE_SEARCH_PARAM = 'message';

/** A conversation, at one of its messages (on its version, shown if another was). */
export const messagePath = (conversationId: string, messageId: string) =>
  `${conversationPath(conversationId)}?${new URLSearchParams({ [MESSAGE_SEARCH_PARAM]: messageId })}`;
