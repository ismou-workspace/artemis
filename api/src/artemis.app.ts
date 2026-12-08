import {
  type CoreStorageClient,
  createPlatform,
  type PlatformConfig,
} from '@ismou-workspace/app-server';
import { ARTEMIS_TOPICS, KEEP_ALIVE_INTERVAL_MS } from '@ismou-workspace/artemis-contracts';
import {
  createApiApp,
  createSilentLogger,
  type Logger,
  type SecretBox,
} from '@ismou-workspace/server-kit';
import { appFaviconSvg } from '@ismou-workspace/ui/brand';
import type { ArtemisConfig } from './artemis.config';
import { artemisManifest, EMBED_PATHS } from './artemis.manifest';
import type { ArtemisDatabase } from './database/artemis-database';
import { createAnthropicClient } from './modules/chat/anthropic.client';
import { createClaudeFiles } from './modules/chat/claude-files';
import { createTurnRoutes } from './modules/chat/turn.routes';
import { createTurnService, INTERRUPTED_ANSWER_ERROR } from './modules/chat/turn.service';
import { createTurnRegistry } from './modules/chat/turn-registry';
import { createConversationRepository } from './modules/conversations/conversation.repository';
import { createConversationRoutes } from './modules/conversations/conversation.routes';
import { createConversationService } from './modules/conversations/conversation.service';
import { createMessageRepository } from './modules/conversations/message.repository';
import { createDictationRoutes } from './modules/dictation/dictation.routes';
import { createDictationService } from './modules/dictation/dictation.service';
import { createGroqGateway } from './modules/dictation/groq.gateway';
import { createEntityGateway } from './modules/entities/entity.gateway';
import { createConversationFileRepository } from './modules/files/conversation-file.repository';
import { createConversationFileRoutes } from './modules/files/conversation-file.routes';
import { createConversationFileService } from './modules/files/conversation-file.service';
import { createMemoryRoutes } from './modules/memory/memory.routes';
import { createMemoryService } from './modules/memory/memory.service';
import { createMemoryFileRepository } from './modules/memory/memory-file.repository';
import { createOpenAiGateway } from './modules/openai/openai.gateway';
import { createAccountPreferenceRepository } from './modules/preferences/account-preference.repository';
import { createPreferencesRoutes } from './modules/preferences/preferences.routes';
import { createPreferencesService } from './modules/preferences/preferences.service';
import { createProjectRepository } from './modules/projects/project.repository';
import { createProjectRoutes } from './modules/projects/project.routes';
import { createProjectService } from './modules/projects/project.service';
import { createProjectFileRepository } from './modules/projects/project-file.repository';
import { createMessageSearchRepository } from './modules/search/message-search.repository';
import { createSearchRoutes } from './modules/search/search.routes';
import { createSearchService } from './modules/search/search.service';
import { createServiceCredentialRepository } from './modules/settings/service-credential.repository';
import { createServiceSettingsRoutes } from './modules/settings/service-settings.routes';
import { createServiceSettingsService } from './modules/settings/service-settings.service';
import { createSkillRepository } from './modules/skills/skill.repository';
import { createSkillRoutes } from './modules/skills/skill.routes';
import { createSkillService } from './modules/skills/skill.service';
import { createBraveGateway } from './modules/visuals/brave.gateway';
import { createPublicWebGateway, type WebFetch } from './modules/visuals/public-web.gateway';
import { createVisualsRoutes } from './modules/visuals/visuals.routes';
import { createVisualsService } from './modules/visuals/visuals.service';
import { createWebLookupRepository } from './modules/visuals/web-lookup.repository';
import { createWebPictureRepository } from './modules/visuals/web-picture.repository';

/** How often attachments people gave up on, and stale web lookups, are dropped. */
const CLEANUP_INTERVAL_MS = 60 * 60 * 1000;

export interface ArtemisAppOptions {
  database: ArtemisDatabase;
  config: ArtemisConfig;
  /** Seals the services' keys in the database, under Artemis's key (`loadSecretKey`). */
  secrets: SecretBox;
  /** Logs every request and failures. Without one (tests), nothing is logged. */
  logger?: Logger;
  /** Outbound HTTP to the core (tests). Defaults to the global `fetch`. */
  fetch?: typeof globalThis.fetch;
  /** Replaces the core storage (tests). Defaults to the platform's. */
  storage?: Pick<CoreStorageClient, 'upload' | 'read' | 'delete'>;
  /** Outbound HTTP to the Claude API (tests). Defaults to the global `fetch`. */
  anthropicFetch?: typeof globalThis.fetch;
  /** Outbound HTTP to Brave Search (tests). Defaults to the global `fetch`. */
  braveFetch?: typeof globalThis.fetch;
  /** Outbound HTTP to Groq (tests). Defaults to the global `fetch`. */
  groqFetch?: typeof globalThis.fetch;
  /** Outbound HTTP to OpenAI (tests). Defaults to the global `fetch`. */
  openaiFetch?: typeof globalThis.fetch;
  /** Outbound HTTP to the open web (tests). Defaults to a fetch reaching public addresses only. */
  webFetch?: WebFetch;
  /** Runs the background work (cleanups) on a timer. Off in tests. */
  background?: boolean;
}

/** What `@ismou-workspace/app-server` needs to know about Artemis. */
export function artemisPlatformConfig(
  config: ArtemisConfig,
  fetch?: typeof globalThis.fetch,
): PlatformConfig {
  return {
    appUrl: config.publicUrl,
    coreUrl: config.coreUrl,
    coreInternalUrl: config.coreInternalUrl,
    manifest: artemisManifest,
    icon: appFaviconSvg('artemis'),
    fetch,
  };
}

/**
 * Composition root of Artemis: an assistant each account talks with. Claude answers with its own
 * tools (it searches and reads the web, runs code and makes files at Anthropic, with its skills)
 * and Artemis's (its memory of each person, saving to projects, pictures OpenAI draws), Brave
 * Search finds the pictures and products it shows, and Groq's Whisper (or OpenAI's
 * GPT-Transcribe) turns what people dictate into text: the outside services administrators set
 * in its settings.
 * Conversations, their files and skills are each account's own, the files on the core storage;
 * temporary conversations go once no page showed them for an hour.
 *
 * `stop` ends the answers being written (each saves what it wrote) and the background work.
 */
export function createArtemisApp({
  database,
  config,
  secrets,
  logger,
  fetch,
  storage,
  anthropicFetch,
  braveFetch,
  groqFetch,
  openaiFetch,
  webFetch,
  background = false,
}: ArtemisAppOptions) {
  const log = logger ?? createSilentLogger();
  const settingsService = createServiceSettingsService({
    credentials: createServiceCredentialRepository(database, secrets),
  });
  settingsService.seed(config.serviceSeeds);

  const conversations = createConversationRepository(database, {
    // The platform is made below: no conversation changes before a request comes.
    changed: (accountId) => void platform.changes.topic(accountId, ARTEMIS_TOPICS.conversations),
  });
  const messages = createMessageRepository(database);
  const interrupted = messages.failRunning(INTERRUPTED_ANSWER_ERROR);
  if (interrupted > 0) log.warn({ count: interrupted }, 'Answers were interrupted by a restart.');
  const indexed = messages.indexMissing();
  if (indexed > 0) log.info({ count: indexed }, 'Messages were added to the search index.');

  // The platform takes the deletion handler, while the services take the platform's storage:
  // the handler reaches them once the core announces a deletion.
  const platform = createPlatform({
    database,
    config: artemisPlatformConfig(config, fetch),
    logger,
    onAccountDeleted: async (accountId) => {
      await conversationService.deleteOwnedBy(accountId);
      await fileService.deleteOwnedBy(accountId);
      await projectService.deleteOwnedBy(accountId);
      preferencesService.forget(accountId);
      memoryService.forgetAll(accountId);
      await skillService.deleteOwnedBy(accountId);
    },
  });

  const anthropic = createAnthropicClient({ fetch: anthropicFetch });
  const openai = createOpenAiGateway({ fetch: openaiFetch });
  const skillService = createSkillService({
    skills: createSkillRepository(database),
    anthropic,
    settings: settingsService,
    logger: log,
  });
  const claudeFiles = createClaudeFiles({ anthropic, settings: settingsService, logger: log });
  const turns = createTurnRegistry({
    // An answer no page saw end is unread, until a page shows its conversation.
    onEnd: ({ conversationId }, followed) => {
      if (!followed) conversations.update(conversationId, { unread: true });
    },
  });
  const preferencesService = createPreferencesService({
    preferences: createAccountPreferenceRepository(database),
  });
  const memoryService = createMemoryService({
    files: createMemoryFileRepository(database),
    preferences: preferencesService,
  });
  const fileService = createConversationFileService({
    files: createConversationFileRepository(database),
    storage: storage ?? platform.storage,
    claudeFiles,
    logger: log,
  });
  const projectService = createProjectService({
    projects: createProjectRepository(database),
    files: createProjectFileRepository(database),
    conversations,
    storage: storage ?? platform.storage,
    claudeFiles,
    changes: platform.changes,
    logger: log,
  });
  const conversationService = createConversationService({
    conversations,
    messages,
    files: fileService,
    turns,
    projects: projectService,
  });
  const turnService = createTurnService({
    conversations,
    messages,
    projects: projectService,
    files: fileService,
    preferences: preferencesService,
    settings: settingsService,
    memory: memoryService,
    skills: skillService,
    openai,
    anthropic,
    turns,
    entities: createEntityGateway({ core: platform.core }),
    logger: log,
  });
  const visualsService = createVisualsService({
    brave: createBraveGateway({ fetch: braveFetch }),
    web: createPublicWebGateway({ fetch: webFetch }),
    pictures: createWebPictureRepository(database),
    lookups: createWebLookupRepository(database),
    settings: settingsService,
    logger: log,
  });

  const searchService = createSearchService({
    conversations: conversationService,
    messages: createMessageSearchRepository(database),
  });

  const dictationService = createDictationService({
    groq: createGroqGateway({ fetch: groqFetch }),
    openai,
    settings: settingsService,
  });

  const timers: NodeJS.Timeout[] = [];
  if (background) {
    const every = (intervalMs: number, task: () => Promise<void> | void, what: string) => {
      const timer = setInterval(() => {
        Promise.resolve()
          .then(task)
          .catch((error: unknown) => log.error({ err: error }, `${what} failed.`));
      }, intervalMs);
      timer.unref();
      timers.push(timer);
    };
    every(CLEANUP_INTERVAL_MS, () => fileService.sweepUnlinked(), 'Dropping unused attachments');
    every(CLEANUP_INTERVAL_MS, () => visualsService.sweep(), 'Dropping stale web lookups');
    every(
      KEEP_ALIVE_INTERVAL_MS,
      () => conversationService.sweepTemporary(),
      'Deleting temporary conversations left',
    );
  }

  const app = createApiApp({
    publicUrl: config.publicUrl,
    routes: [
      platform.routes,
      createServiceSettingsRoutes({
        settingsService,
        requirePermissions: platform.requirePermissions,
        requireAdministrator: platform.requireAdministrator,
      }),
      createPreferencesRoutes({
        preferencesService,
        requirePermissions: platform.requirePermissions,
      }),
      createConversationRoutes({
        conversationService,
        requirePermissions: platform.requirePermissions,
      }),
      createProjectRoutes({
        projectService,
        requirePermissions: platform.requirePermissions,
      }),
      createSearchRoutes({ searchService, requirePermissions: platform.requirePermissions }),
      createTurnRoutes({
        turnService,
        conversationService,
        turns,
        requirePermissions: platform.requirePermissions,
      }),
      createConversationFileRoutes({
        fileService,
        requirePermissions: platform.requirePermissions,
      }),
      createMemoryRoutes({ memoryService, requirePermissions: platform.requirePermissions }),
      createSkillRoutes({ skillService, requirePermissions: platform.requirePermissions }),
      createVisualsRoutes({ visualsService, requirePermissions: platform.requirePermissions }),
      createDictationRoutes({
        dictationService,
        requirePermissions: platform.requirePermissions,
      }),
    ],
    webClient: config.webRoot
      ? { root: config.webRoot, serverPrefixes: ['/api/', '/.well-known/'] }
      : undefined,
    // The assistant's page, framed by every app's dock.
    embeddable: { paths: EMBED_PATHS, ancestors: platform.frameAncestors },
    logger,
  });

  return {
    app,
    /** Deletes the temporary conversations left now: the background work does it every 5 minutes. */
    sweepTemporary: (now?: number) => conversationService.sweepTemporary(now),
    /** Ends the answers being written and the background work. */
    stop(): Promise<void> {
      for (const timer of timers) clearInterval(timer);
      return turns.stopAll();
    },
  };
}
