import type { Effort, EntityChangeOperation, Service } from '@ismou-workspace/artemis-contracts';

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
    projects: 'Projects',
    newProject: 'New project',
    noProjects: 'Group conversations with their instructions and files.',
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
    moveToProject: 'Move to project',
    removeFromProject: 'Remove from project',
    moveFailed: (title: string) => `“${title}” could not be moved`,
    running: 'Artemis is answering',
    unread: 'New answer',
  },
  projects: {
    notFound: 'Project not found',
    notFoundDescription: 'It was deleted, or it was never yours.',
    startNew: 'Start a conversation',
    loadFailed: 'The projects could not be loaded',
    conversations: 'Conversations',
    form: {
      createTitle: 'New project',
      editTitle: 'Edit the project',
      description:
        'Its conversations follow its instructions and share its files: Artemis finds them in its sandbox.',
      name: 'Name',
      invalidName: (max: number) => `Give it a name of ${max} characters at most.`,
      color: 'Colour',
      colors: {
        blue: 'Blue',
        cyan: 'Turquoise',
        green: 'Green',
        violet: 'Violet',
        yellow: 'Yellow',
        orange: 'Orange',
        red: 'Red',
      },
      instructions: 'Instructions',
      instructionsHint: 'What Artemis should know or follow in this project’s conversations.',
      instructionsPlaceholder: 'The garden is 40 m², facing south.',
      instructionsTooLong: (max: number) => `Keep them under ${max} characters.`,
      failed: 'The project could not be saved',
    },
    delete: {
      title: (name: string) => `Delete “${name}”?`,
      description:
        'The project goes for good, with its files. Its conversations stay, outside any project.',
      failed: 'The project could not be deleted',
    },
    files: {
      title: 'Files',
      add: 'Add files',
      empty: 'Add the files its conversations need: Artemis can also save files here.',
      savedByArtemis: 'Saved by Artemis',
      remove: (name: string) => `Remove ${name}`,
      tooLarge: (megabytes: number) => `These files are over ${megabytes} MB`,
      uploadFailed: 'The files could not all be added',
      removeFailed: 'The file could not be removed',
      loadFailed: 'The files could not be loaded',
    },
  },
  chat: {
    efforts: {
      label: 'Effort',
      names: {
        low: 'Low',
        medium: 'Medium',
        high: 'High',
        max: 'Max',
      } satisfies Record<Effort, string>,
      hints: {
        low: 'Quick replies',
        medium: 'Everyday tasks',
        high: 'Complex work',
        max: 'The hardest problems',
      } satisfies Record<Effort, string>,
    },
    placeholder: 'Ask Artemis anything',
    attach: 'Attach',
    uploadFiles: 'Upload files',
    /** The `+` menu: one of the types the person's apps provide. */
    addEntities: (plural: string) => `Add ${plural}`,
    /** The page the message is written from, in the assistant's dock. */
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
    dictationFailed: 'Your dictation could not be written',
    longConversation:
      'This conversation is long: each answer now costs five times as much. A new conversation costs less.',
    intro: {
      mascot: 'Artemis',
      unavailable: 'An administrator needs to give Artemis its Claude key before it can answer.',
      unavailableForAdministrators: 'Give Artemis its Claude key in the settings to start.',
      setUp: 'Open the settings',
    },
    temporary: {
      title: 'Temporary chat',
      modes: {
        personalized: 'Personalized',
        unpersonalized: 'Not personalized',
      },
      hints: {
        personalized: 'Artemis knows you, remembers nothing',
        unpersonalized: 'Artemis knows nothing about you',
      },
      notPersonalized: 'Not personalized',
      notice: 'Not saved to your history or memory, and deleted an hour after you leave it.',
      anonymous: 'Artemis knows nothing about you here.',
    },
    activity: {
      working: 'Working',
      workingFor: (duration: string) => `Working ${duration}`,
      workedFor: (duration: string) => `Worked for ${duration}`,
      thought: 'Thought',
      thoughtFor: (duration: string) => `Thought for ${duration}`,
      thoughtBriefly: 'Thought for less than a second',
      thinking: 'Thinking',
      thinkingFor: (duration: string) => `Thinking ${duration}`,
      steps: (count: number) => plural(count, '1 step', `${count} steps`),
      /** "12s", "5m 32s". */
      duration: (seconds: number) =>
        seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`,
    },
    tools: {
      searched: (query: string) => `Searched “${query}”`,
      read: (site: string) => `Read ${site}`,
      ranCode: 'Ran code',
      ran: (command: string) => `Ran ${command}`,
      opened: (name: string) => `Opened ${name}`,
      wrote: (name: string) => `Wrote ${name}`,
      edited: (name: string) => `Edited ${name}`,
      memoryLooked: 'Looked through its memory',
      memoryRead: (name: string) => `Recalled ${name}`,
      memoryWrote: (name: string) => `Remembered in ${name}`,
      memoryForgot: (name: string) => `Forgot ${name}`,
      memoryRenamed: (from: string, to: string) => `Renamed ${from} to ${to} in its memory`,
      savedToProject: (name: string) => `Saved ${name} to the project`,
      drewImage: (name: string) => `Drew ${name}`,
      used: (tool: string) => `Used ${tool}`,
      exitCode: (code: number) => `Ended with code ${code}.`,
      /** A type's plural, lowercase, when it isn't known: "entities". */
      entities: 'entities',
      foundEntities: (plural: string) => `Looked through your ${plural}`,
      searchedEntities: (plural: string, query: string) => `Searched your ${plural} for “${query}”`,
      readEntity: (plural: string) => `Read one of your ${plural}`,
      readEntityFile: (plural: string) => `Read the content of one of your ${plural}`,
      describedType: (plural: string) => `Looked at what ${plural} hold`,
      createdEntity: (plural: string) => `Added to your ${plural}`,
      updatedEntity: (plural: string) => `Changed one of your ${plural}`,
      deletedEntity: (plural: string) => `Deleted one of your ${plural}`,
      ranPageAction: (action: string) => `Acted on the page: ${action}`,
    },
    /** A change the person confirms before it is made. */
    confirmation: {
      titles: {
        create: 'Add this?',
        update: 'Change this?',
        delete: 'Delete this?',
      } satisfies Record<EntityChangeOperation, string>,
      allow: 'Allow',
      deny: 'Deny',
      allowAll: 'Allow every change for the rest of this answer',
      expires: 'Without an answer within 10 minutes, nothing is changed.',
      empty: 'Empty',
      failed: 'Your answer could not be sent',
    },
  },
  embed: {
    newConversation: 'New conversation',
    /** What the dock's composer invites to write. */
    placeholder: 'Ask Artemis',
    /** Signed out, the dock's one line, beside its Connect button. */
    signedOut: 'Connect to ask Artemis',
    /** The card holding the latest answer, as a region. */
    answer: 'Artemis’s answer',
    signedInTitle: 'You are connected',
    signedInDescription: 'You can close this window.',
  },
  visuals: {
    loadingImages: 'Loading pictures',
    rating: (rating: number) => `${rating} / 5`,
  },
  search: {
    placeholder: 'Search in Artemis',
    conversations: 'Conversations',
    messages: 'Messages',
    recent: 'Recent conversations',
  },
  settings: {
    title: 'Settings',
    description: 'How Artemis answers you, and what it remembers.',
    tabs: {
      general: 'General',
      memory: 'Memory',
      skills: 'Skills',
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
      memoryHint:
        'Artemis notes what it learns about you as you talk, and recalls it in new conversations.',
      saved: 'Preferences saved',
      saveFailed: 'Your preferences could not be saved',
    },
    memory: {
      title: 'Memory',
      description:
        'What Artemis noted about you, in its own files. Read them, correct them, or forget them.',
      loading: 'Loading memory',
      loadFailed: 'Memory could not be loaded',
      empty: 'Nothing remembered yet',
      emptyDescription: 'Artemis notes what is worth remembering as you talk.',
      updated: (date: string) => `Updated ${date}`,
      forget: (name: string) => `Forget ${name}`,
      forgetFailed: 'Artemis could not forget it',
      fileDescription: 'Artemis reads this file in new conversations. Correct it as you like.',
      content: 'Content',
      tooLong: (max: number) => `At most ${max} characters.`,
      saveFailed: 'The file could not be saved',
    },
    skills: {
      title: 'Skills',
      description:
        'Instructions, scripts and resources Artemis uses for specific tasks, each in a folder with a SKILL.md file. Anthropic’s skills also let it create Excel, PowerPoint, Word and PDF files.',
      add: 'Add a skill',
      addHint:
        'A .zip of the skill’s folder, or just its SKILL.md. A skill with the same name as an existing one replaces it.',
      loading: 'Loading skills',
      loadFailed: 'The skills could not be loaded',
      empty: 'You have no skills yet',
      emptyDescription: 'Add one to show Artemis how you want a task done.',
      off: 'Off',
      turnOn: (name: string) => `Turn ${name} on`,
      turnOff: (name: string) => `Turn ${name} off`,
      remove: (name: string) => `Remove ${name}`,
      tooLarge: (megabytes: number) => `A skill can’t be larger than ${megabytes} MB.`,
      full: (max: number) => `You can’t have more than ${max} skills: remove one first.`,
      uploadFailed: 'The skill could not be added',
      updateFailed: 'The skill could not be changed',
      removeFailed: 'The skill could not be removed',
    },
    forgetAll: {
      sectionTitle: 'Forget everything',
      sectionDescription: 'Artemis forgets all it remembers about you. Your conversations stay.',
      open: 'Forget everything',
      title: 'Forget everything?',
      description: 'Every file of Artemis’s memory of you goes for good.',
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
        brave: 'Brave Search',
        groq: 'Groq',
        openai: 'OpenAI',
      } satisfies Record<Service, string>,
      descriptions: {
        anthropic:
          'Anthropic’s Claude answers, searches and reads the web, runs code, makes files and remembers. Artemis needs it to work at all.',
        brave: 'Image search: Artemis shows pictures and products.',
        groq: 'Speech to text (Whisper Large v3): people dictate their messages.',
        openai:
          'Pictures drawn and edited (GPT Image), and speech to text (GPT-Transcribe) when Groq isn’t set.',
      } satisfies Record<Service, string>,
      removeDescriptions: {
        anthropic: 'Artemis stops answering until Claude is set again.',
        brave: 'Answers stop showing pictures and products.',
        groq: 'People stop dictating their messages, unless OpenAI is set.',
        openai: 'Artemis stops drawing pictures; dictation stops too, unless Groq is set.',
      } satisfies Record<Service, string>,
      configured: 'Set up',
      notConfigured: 'Not set up',
      key: 'Key',
      keyReplaced: 'A new key replaces the saved one.',
      keyTooShort: (length: number) => `At least ${length} characters.`,
      saved: (name: string) => `${name} saved`,
      saveFailed: 'The service could not be saved',
      removeTitle: (name: string) => `Remove ${name}?`,
      removeFailed: 'The service could not be removed',
    },
  },
};

export type ArtemisMessages = typeof en;
