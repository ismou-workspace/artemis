import type { EntityChangeOperation, Feature, Service } from '@ismou-workspace/artemis-contracts';
import { TOOL_STEP_MESSAGES } from '@ismou-workspace/artemis-contracts/client';

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

/**
 * Every text of Artemis's web client, in English (the source). Shared texts (`common`, the
 * design system's) come from `@ismou-workspace/translations`.
 */
export const en = {
  layout: {
    appName: 'Artemis',
    navigation: 'Artemis',
    settings: 'Settings',
    askArtemis: 'Ask Artemis',
    backToArtemis: 'Back to Artemis',
  },
  chats: {
    section: 'Side chats',
    new: 'New chat',
    none: 'The chats you start on the side show here.',
    unread: 'New answer',
    running: 'Artemis is answering',
  },
  assistant: {
    placeholder: 'Ask Artemis anything…',
    thinking: 'Thinking…',
    followUp: 'Follow up',
    answer: 'Artemis’s answer',
  },
  conversations: {
    untitled: 'New conversation',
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
    placeholder: 'Ask Artemis anything',
    attach: 'Attach',
    uploadFiles: 'Upload files',
    /** The `+` menu: one of the types the person's apps provide. */
    addEntities: (plural: string) => `Add ${plural}`,
    dropFiles: 'Drop files to attach them',
    send: 'Send',
    editMessage: 'Your message',
    copy: 'Copy',
    copied: 'Copied',
    edit: 'Edit',
    /** The right-click menu of an answer's bubbles, and of a message's. */
    answerActions: 'Actions for this answer',
    messageActions: 'Actions for this message',
    /** The emoji Artemis reacts with to a message of the person's. */
    reaction: 'Reaction from Artemis',
    copyFullAnswer: 'Copy full answer',
    regenerate: 'Regenerate',
    seeSteps: 'See steps',
    seeRaw: 'See raw message',
    rawTitle: 'Raw message',
    rawFailed: 'The raw message could not be loaded',
    attachmentUnsupported: (name: string) =>
      `Artemis can’t read “${name}”: without a computer, only images, PDFs and short text files can be attached.`,
    stepsTitle: 'Steps',
    /** Developer mode: the compacted spans of a conversation, between the messages they cover. */
    compaction: {
      separator: (first: number, last: number) => `Turns ${first} to ${last} compacted`,
      actions: 'Actions for this compacted span',
      details: 'Details',
      detailsTitle: 'Compacted span',
      id: 'Id',
      turns: 'Turns',
      model: 'Model',
      tokens: 'Tokens',
      tokenCount: (input: number, output: number) => `${input} in, ${output} out`,
      createdAt: 'Created',
      keywords: 'Keywords',
      small: 'Short summary',
      detailed: 'Detailed summary',
      ledger: 'Tool calls',
      noLedger: 'No tool call in these turns.',
    },
    /** Developer mode: every compacted span of the conversation, from the context window's details. */
    compactions: {
      title: 'Compactions',
      none: 'No compaction yet.',
      listLabel: 'Compacted spans of this conversation',
      viewLabel: 'View',
      views: {
        compaction: 'Compaction',
        small: 'Short',
        detailed: 'Detailed',
      },
    },
    /** Developer mode: how far the conversation's prompt is from its next compaction. */
    context: {
      label: 'Context window',
      ringLabel: (percent: string) => `Context at ${percent} of the compaction trigger`,
      ofWindow: (percent: string, window: string) => `${percent} of the ${window} window`,
      beforeCompaction: (trigger: string) => `of ${trigger} before the next compaction`,
      toGo: (tokens: string) => `${tokens} to go`,
      compactsAtAnswerEnd: 'Compacts when this answer ends',
      waitingForTurns: 'Over the trigger, waiting for more full turns to compact',
      segments: {
        turns: 'Recent turns',
        memory: 'Memory',
        overhead: 'System prompt and tools',
      },
      turnCount: (count: number) => (count === 1 ? '1 turn' : `${count} turns`),
      spanCount: (count: number) => (count === 1 ? '1 span' : `${count} spans`),
      rows: {
        compactions: 'Compactions',
        compactedTurns: 'Compacted',
        status: 'Status',
      },
      status: {
        idle: 'Idle',
        compacting: 'Compacting now',
        paused: 'Paused after failures',
      },
      none: 'None yet',
      estimated: 'Estimated from the text, as compaction counts it.',
      measured: (tokens: string) => `Last answer measured ${tokens} tokens`,
      showCompactions: 'View compactions',
    },
    versions: 'Versions',
    version: (number: number) => `Version ${number}`,
    stopped: 'Stopped.',
    answerFailed: 'The answer failed',
    sendFailed: 'Something went wrong',
    unknownError: 'Something went wrong.',
    attachmentTooLarge: (name: string, megabytes: number) =>
      `${name} is larger than ${megabytes} MB.`,
    attachmentFailed: (name: string, reason: string) => `${name} could not be attached: ${reason}`,
    dictationFailed: 'Your dictation could not be written',
    intro: {
      unavailable: 'An administrator needs to give Artemis its Melious key before it can answer.',
      unavailableForAdministrators: 'Give Artemis its Melious key in the settings to start.',
      setUp: 'Open the settings',
    },
    activity: {
      working: 'Working',
      workingFor: (duration: string) => `Working ${duration}`,
      workedFor: (duration: string) => `Worked for ${duration}`,
      thought: 'Thought',
      thinking: 'Thinking',
      steps: (count: number) => plural(count, '1 step', `${count} steps`),
      memoryRead: 'Read memory, skills and context',
      contextRead: 'Read memory and context',
      effortChosen: (level: string) => `Jev chose the reasoning: ${level}`,
      effortUnchosen: 'Jev didn’t answer: default reasoning',
      /** A time between two steps that none of them took. */
      waiting: 'Waiting',
      /** What something done while the step before ran took. */
      meanwhile: (time: string) => `${time} in parallel`,
      /** How long a message sent meanwhile waited for the answer to take it. */
      waited: (time: string) => `waited ${time}`,
    },
    /** The status line under the header while an answer runs: the step it is on. */
    status: {
      searching: 'Searching the web…',
      command: 'Running a command…',
      files: 'Working on files…',
      drawing: 'Drawing a picture…',
      thinking: 'Thinking…',
      working: 'Working…',
      writing: 'Writing…',
    },
    /** A message sent while an answer is written: shown until the answer takes it in. */
    /** Under the message just sent, once Artemis got it. */
    seen: 'Seen',
    steerPending: 'Waiting for the current step to end',
    steerFiles: (count: number) => (count === 1 ? '1 file' : `${count} files`),
    tools: TOOL_STEP_MESSAGES.en,
    /** A change the person confirms before it is made. */
    confirmation: {
      titles: {
        create: 'Add this?',
        update: 'Change this?',
        delete: 'Delete this?',
        operate: 'Do this?',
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
    /** Signed out, the dock's one line, beside its Connect button. */
    signedOut: 'Connect to ask Artemis',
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
      memory: 'Memory',
      skills: 'Skills',
      danger: 'Danger zone',
      administration: 'Administration',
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
      open: 'Open',
      delete: 'Forget',
      actionsFor: (name: string) => `Actions for ${name}`,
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
        'Instructions, scripts and resources Artemis uses for specific tasks, each in a folder of its computer with a SKILL.md file. It can write some too.',
      add: 'Add a skill',
      addHint:
        'A .zip of the skill’s folder, or just its SKILL.md. A skill with the same name as an existing one replaces it.',
      loading: 'Loading skills',
      loadFailed: 'The skills could not be loaded',
      empty: 'You have no skills yet',
      emptyDescription: 'Add one to show Artemis how you want a task done.',
      off: 'Off',
      enable: 'Turn on',
      disable: 'Turn off',
      delete: 'Delete',
      actionsFor: (name: string) => `Actions for ${name}`,
      turnOn: (name: string) => `Turn ${name} on`,
      turnOff: (name: string) => `Turn ${name} off`,
      remove: (name: string) => `Remove ${name}`,
      tooLarge: (megabytes: number) => `A skill can’t be larger than ${megabytes} MB.`,
      full: (max: number) => `You can’t have more than ${max} skills: remove one first.`,
      uploadFailed: 'The skill could not be added',
      updateFailed: 'The skill could not be changed',
      removeFailed: 'The skill could not be removed',
    },
    conversations: {
      title: 'Delete all conversations',
      description:
        'Every conversation goes for good, with its files and what Artemis remembered from them. Artemis’s main chat starts again, empty.',
      open: 'Delete all conversations',
      dialogTitle: 'Delete every conversation?',
      dialogDescription:
        'Your main chat and all your side chats go for good. This cannot be undone.',
      confirm: 'Delete everything',
      failed: 'The conversations could not be deleted',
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
    developer: {
      title: 'Developer mode',
      description:
        'For administrators. Shows where each compacted span of turns starts and ends in your conversations, and what it holds: a separator between spans, and their details from a right-click.',
      label: 'Developer mode',
      hint: 'Off by default. Only you see it: other accounts never do.',
      loadFailed: 'Developer mode could not be loaded',
      saveFailed: 'Developer mode could not be saved',
    },
    providers: {
      title: 'Providers',
      description:
        'The outside services Artemis reaches, for everyone: only administrators see and set them.',
      loadFailed: 'The providers could not be loaded',
      emptyTitle: 'No provider yet',
      emptyDescription: 'Add one with its API key: Artemis needs a model provider to answer.',
      add: 'Add a provider',
      addDescription: 'Each provider brings its features.',
      allAdded: 'Every provider is set up.',
      back: 'Back to the providers',
      names: {
        melious: 'Melious',
        mistral: 'Mistral AI',
        brave: 'Brave Search',
        openai: 'OpenAI',
        exa: 'Exa',
        typesafe: 'TypeSafe AI',
        anthropic: 'Anthropic',
        dormice: 'Dormice',
      } satisfies Record<Service, string>,
      removeDescriptions: {
        melious:
          'Conversations that use a Melious model stop answering, and its web search stops, until Melious is set again.',
        mistral: 'Conversations that use a Mistral model stop answering until it is set again.',
        brave: 'Answers stop showing pictures and products.',
        openai:
          'Artemis stops drawing pictures and writing live dictation, and conversations that use an OpenAI model stop answering.',
        exa: 'Artemis stops searching the web with Exa.',
        typesafe: 'The reasoning effort is no longer chosen automatically.',
        anthropic: 'Conversations that use a Claude model stop answering until it is set again.',
        dormice:
          'Computers stop working, and skills with them. The sandboxes stay on the Dormice server.',
      } satisfies Record<Service, string>,
      keyDescriptions: {
        melious: 'Its API key, from your Melious account.',
        mistral: 'Its API key, from your Mistral AI account.',
        brave:
          'Up to three keys are used in turn: the credit error comes only when all of them are spent.',
        openai: 'Its API key, from your OpenAI account.',
        exa: 'Its API key, from your Exa account.',
        typesafe:
          'Its API key, from the TypeSafe AI console. Its decision model, Jev, can then choose the reasoning effort for each message.',
        anthropic: 'Its API key, from your Claude Console account.',
        dormice: 'The address of your Dormice server and its API token.',
      } satisfies Record<Service, string>,
      key: 'API key',
      address: 'Server address',
      region: {
        label: (name: string) => `Where ${name} runs`,
        auto: 'Auto',
        eu: 'EU',
        us: 'US',
        price: (factor: number) => `×${factor} price`,
      },
      keyTooShort: (length: number) => `At least ${length} characters.`,
      options: (name: string) => `Manage ${name}`,
      replaceKey: 'Replace the key',
      addKey: 'Add a key',
      removeKey: (keyHint: string) => `Remove the key ending ${keyHint}`,
      remove: 'Remove provider',
      keyRemoveFailed: 'The key could not be removed',
      saved: (name: string) => `${name} saved`,
      saveFailed: 'The provider could not be saved',
      removeTitle: (name: string) => `Remove ${name}?`,
      removeKeys: (count: number) =>
        count === 1 ? 'Its key is removed.' : `All ${count} keys are removed.`,
      removeFailed: 'The provider could not be removed',
    },
    features: {
      title: 'Features',
      description: 'Which provider does what, among those set up above.',
      loadFailed: 'The features could not be loaded',
      none: 'No provider',
      builtin: 'Built into the model',
      saved: 'Choice saved',
      saveFailed: 'The choice could not be saved',
      levels: {
        none: 'None',
        low: 'Low',
        medium: 'Medium',
        high: 'High',
        xhigh: 'Very high',
        max: 'Maximum',
        auto: 'Auto - Jev - Typesafe AI',
      },
      names: {
        chat: 'Answers',
        reasoning: 'Reasoning',
        dictation: 'Dictation',
        images: 'Image generation',
        visuals: 'Pictures and products',
        webSearch: 'Web search',
        sandbox: 'Computer and skills',
      } satisfies Record<'chat' | 'reasoning' | Feature, string>,
      descriptions: {
        chat: 'The model of new conversations. A conversation keeps the one it started with.',
        reasoning: 'How hard the model thinks before answering, kept for each model.',
        dictation: 'OpenAI writes as you speak; Melious once you are done.',
        images: 'Pictures drawn and edited.',
        visuals: 'Pictures and products found on the web.',
        webSearch:
          'Searching and reading the web. Built in: the model’s own, when it has one; else Brave or Exa.',
        sandbox: 'A permanent sandbox per person, and the skills kept in it.',
      } satisfies Record<'chat' | 'reasoning' | Feature, string>,
      price: (price: { currency: string; input: number; output: number }) =>
        `${price.input} / ${price.output} ${price.currency} per million tokens (in / out)`,
    },
  },
};

export type ArtemisMessages = typeof en;
