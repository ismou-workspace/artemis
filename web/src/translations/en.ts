import type { Effort, Service } from '@ismou-workspace/artemis-contracts';

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

/**
 * Every text of Artemis's web client, in English (the source). Shared texts (`common`, the
 * design system's) come from `@ismou-workspace/translations`.
 */
export const en = {
  layout: {
    appName: 'Artemis',
    navigation: 'Artemis',
    newConversation: 'New conversation',
    settings: 'Settings',
    conversations: 'Conversations',
    noConversations: 'Your conversations will show here.',
    backToArtemis: 'Back to Artemis',
  },
  conversations: {
    untitled: 'New conversation',
    notFound: 'Conversation not found',
    notFoundDescription: 'It was deleted, or it was never yours.',
    startNew: 'Start a conversation',
    loadFailed: 'The conversation could not be loaded',
    rename: {
      title: 'Rename the conversation',
      name: 'Name',
      invalidTitle: 'Give it a name of 200 characters at most.',
      failed: 'The conversation could not be renamed',
    },
    delete: {
      title: (title: string) => `Delete “${title}”?`,
      description:
        'The conversation goes for good, with its files and what Artemis remembered from it.',
      failed: 'The conversation could not be deleted',
    },
  },
  chat: {
    efforts: {
      label: 'Effort',
      names: {
        auto: 'Auto',
        low: 'Low',
        medium: 'Medium',
        high: 'High',
      } satisfies Record<Effort, string>,
      hints: {
        auto: 'Artemis picks for each answer',
        low: 'Quick replies',
        medium: 'Everyday tasks',
        high: 'Complex work',
      } satisfies Record<Effort, string>,
    },
    placeholder: 'Ask Artemis anything',
    attach: 'Attach files',
    dropFiles: 'Drop files to attach them',
    send: 'Send',
    editMessage: 'Your message',
    copy: 'Copy',
    copied: 'Copied',
    edit: 'Edit',
    retry: 'Write again',
    stopped: 'Stopped.',
    answerFailed: 'The answer failed',
    sendFailed: 'Something went wrong',
    unknownError: 'Something went wrong.',
    attachmentTooLarge: (name: string, megabytes: number) =>
      `${name} is larger than ${megabytes} MB.`,
    attachmentFailed: (name: string, reason: string) => `${name} could not be attached: ${reason}`,
    intro: {
      mascot: 'Artemis',
      unavailable: 'An administrator needs to give Artemis its Claude key before it can answer.',
      unavailableForAdministrators: 'Give Artemis its Claude key in the settings to start.',
      setUp: 'Open the settings',
    },
    activity: {
      working: 'Working',
      thought: 'Thought',
      thinking: 'Thinking',
      steps: (count: number) => plural(count, '1 step', `${count} steps`),
      remembered: (count: number) =>
        plural(count, 'Remembered 1 thing', `Remembered ${count} things`),
    },
    tools: {
      searched: (query: string) => `Searched “${query}”`,
      read: (site: string) => `Read ${site}`,
      ran: (command: string) => `Ran ${command}`,
      opened: (path: string) => `Opened ${path}`,
      wrote: (path: string) => `Wrote ${path}`,
      edited: (path: string) => `Edited ${path}`,
      shared: (name: string) => `Shared ${name}`,
      searchedMemory: (query: string) => `Searched memory for “${query}”`,
      askedMemory: (question: string) => `Asked memory “${question}”`,
      savedMemory: 'Saved the conversation to memory',
      used: (tool: string) => `Used ${tool}`,
      exitCode: (code: number) => `Ended with code ${code}.`,
    },
  },
  visuals: {
    loadingImages: 'Loading pictures',
    rating: (rating: number) => `${rating} / 5`,
  },
  settings: {
    title: 'Settings',
    description: 'How Artemis answers you, and what it remembers.',
    tabs: {
      general: 'General',
      memory: 'Memory',
      administration: 'Administration',
    },
    preferences: {
      title: 'Your preferences',
      description: 'They apply to every conversation you start.',
      loadFailed: 'Your preferences could not be loaded',
      instructions: 'Instructions',
      instructionsHint: 'What Artemis should know about you, or how it should answer.',
      instructionsPlaceholder: 'I am a teacher in Lyon. Answer briefly, in French.',
      instructionsTooLong: (max: number) => `At most ${max} characters.`,
      effort: 'Effort',
      effortHint:
        'How much Artemis thinks before it answers, in new conversations. You may pick another in each one.',
      memory: 'Remember what I tell Artemis',
      memoryHint: 'Artemis learns from each conversation once you leave it, and recalls it later.',
      memoryUnavailable: 'Memory is not set up: an administrator gives Artemis a Hindsight server.',
      saved: 'Preferences saved',
      saveFailed: 'Your preferences could not be saved',
    },
    memory: {
      title: 'Memory',
      description: 'What Artemis remembers about you. Forget what it should not.',
      search: 'Search memories',
      loading: 'Loading memories',
      loadFailed: 'Memories could not be loaded',
      empty: 'Nothing remembered yet',
      emptyDescription: 'Artemis learns from each conversation once you leave it.',
      noMatch: 'No memory matches',
      showMore: 'Show more',
      forget: 'Forget',
    },
    forgetAll: {
      sectionTitle: 'Forget everything',
      sectionDescription: 'Artemis forgets all it remembers about you. Your conversations stay.',
      open: 'Forget everything',
      title: 'Forget everything?',
      description: 'Everything Artemis remembers about you goes for good.',
      confirm: 'Forget everything',
      failed: 'Artemis could not forget',
    },
    services: {
      title: 'Services',
      description:
        'The services Artemis reaches, for everyone: only administrators see and set them.',
      loadFailed: 'The services could not be loaded',
      names: {
        anthropic: 'Claude',
        hindsight: 'Hindsight',
        e2b: 'E2B',
        exa: 'Exa',
        brave: 'Brave Search',
        typesafe: 'TypeSafe',
      } satisfies Record<Service, string>,
      descriptions: {
        anthropic: 'Anthropic’s models answer. Artemis needs them to work at all.',
        hindsight: 'A memory server: Artemis remembers people across conversations.',
        e2b: 'A sandbox: Artemis runs code, reads the files people attach and makes files. In E2B’s cloud, or self-hosted.',
        exa: 'Web search: Artemis searches and reads the web.',
        brave: 'Image search: Artemis shows pictures and products.',
        typesafe:
          'Jev, a decision model: it picks how much Artemis thinks when the effort is Auto. Without it, Auto answers at medium.',
      } satisfies Record<Service, string>,
      removeDescriptions: {
        anthropic: 'Artemis stops answering until Claude is set again.',
        hindsight:
          'Artemis stops remembering. What the server holds stays there until it is set again.',
        e2b: 'Artemis stops running code and making files.',
        exa: 'Artemis stops searching the web.',
        brave: 'Answers stop showing pictures and products.',
        typesafe: 'Auto answers are written at medium effort.',
      } satisfies Record<Service, string>,
      configured: 'Set up',
      notConfigured: 'Not set up',
      url: 'Address',
      urlHints: {
        hindsight: 'Where Artemis reaches the Hindsight server.',
        e2b: 'A self-hosted E2B’s API. Leave it empty for E2B’s cloud.',
      } satisfies Partial<Record<Service, string>>,
      sandboxUrl: 'Sandbox address',
      sandboxUrlHint: 'Where its sandboxes are reached, when not at the address above.',
      key: 'Key',
      keyKept: 'Leave it empty to keep the saved key.',
      keyOptional: 'Only if the server asks for one.',
      keyTooShort: (length: number) => `At least ${length} characters.`,
      saved: (name: string) => `${name} saved`,
      saveFailed: 'The service could not be saved',
      removeTitle: (name: string) => `Remove ${name}?`,
      removeFailed: 'The service could not be removed',
    },
  },
};

export type ArtemisMessages = typeof en;
