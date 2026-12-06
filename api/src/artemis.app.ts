import {
  type CoreStorageClient,
  createPlatform,
  type PlatformConfig,
} from '@ismou-workspace/app-server';
import { createApiApp, createSilentLogger, type Logger } from '@ismou-workspace/server-kit';
import { appFaviconSvg } from '@ismou-workspace/ui/brand';
import type { ArtemisConfig } from './artemis.config';
import { artemisManifest } from './artemis.manifest';
import type { ArtemisDatabase } from './database/artemis-database';
import { createAnthropicClient } from './modules/chat/anthropic.client';
import { createTurnRoutes } from './modules/chat/turn.routes';
import { createTurnService, INTERRUPTED_ANSWER_ERROR } from './modules/chat/turn.service';
import { createTurnRegistry } from './modules/chat/turn-registry';
import { createConversationRepository } from './modules/conversations/conversation.repository';
import { createConversationRoutes } from './modules/conversations/conversation.routes';
import { createConversationService } from './modules/conversations/conversation.service';
import { createMessageRepository } from './modules/conversations/message.repository';
import { createEffortService } from './modules/effort/effort.service';
import { createTypesafeClient } from './modules/effort/typesafe.client';
import { createConversationFileRepository } from './modules/files/conversation-file.repository';
import { createConversationFileRoutes } from './modules/files/conversation-file.routes';
import { createConversationFileService } from './modules/files/conversation-file.service';
import { createActiveConversationRepository } from './modules/memory/active-conversation.repository';
import { createHindsightClient, type HindsightClient } from './modules/memory/hindsight.client';
import { createMemoryRoutes } from './modules/memory/memory.routes';
import { createMemoryService } from './modules/memory/memory.service';
import { createAccountPreferenceRepository } from './modules/preferences/account-preference.repository';
import { createPreferencesRoutes } from './modules/preferences/preferences.routes';
import { createPreferencesService } from './modules/preferences/preferences.service';
import { createProjectRepository } from './modules/projects/project.repository';
import { createProjectRoutes } from './modules/projects/project.routes';
import { createProjectService } from './modules/projects/project.service';
import { createProjectFileRepository } from './modules/projects/project-file.repository';
import { createE2bSandboxClient } from './modules/sandbox/e2b-sandbox.client';
import { createSandboxService } from './modules/sandbox/sandbox.service';
import { createServiceCredentialRepository } from './modules/settings/service-credential.repository';
import { createServiceSettingsRoutes } from './modules/settings/service-settings.routes';
import { createServiceSettingsService } from './modules/settings/service-settings.service';
import { createBraveGateway } from './modules/visuals/brave.gateway';
import { createPublicWebGateway, type WebFetch } from './modules/visuals/public-web.gateway';
import { createVisualsRoutes } from './modules/visuals/visuals.routes';
import { createVisualsService } from './modules/visuals/visuals.service';
import { createWebLookupRepository } from './modules/visuals/web-lookup.repository';
import { createWebPictureRepository } from './modules/visuals/web-picture.repository';
import { createExaClient } from './modules/web-search/exa.client';

/**
 * How often memory looks for the conversations people left, and whether it is time for its
 * nightly consolidation.
 */
const MEMORY_SWEEP_INTERVAL_MS = 60 * 1000;

/** How often attachments people gave up on, and stale web lookups, are dropped. */
const CLEANUP_INTERVAL_MS = 60 * 60 * 1000;

export interface ArtemisAppOptions {
  database: ArtemisDatabase;
  config: ArtemisConfig;
  /** Logs every request and failures. Without one (tests), nothing is logged. */
  logger?: Logger;
  /** Outbound HTTP to the core (tests). Defaults to the global `fetch`. */
  fetch?: typeof globalThis.fetch;
  /** Replaces the core storage (tests). Defaults to the platform's. */
  storage?: Pick<CoreStorageClient, 'upload' | 'read' | 'delete'>;
  /** Outbound HTTP to the Claude API (tests). Defaults to the global `fetch`. */
  anthropicFetch?: typeof globalThis.fetch;
  /** Outbound HTTP to Exa (tests). Defaults to the global `fetch`. */
  exaFetch?: typeof globalThis.fetch;
  /** Outbound HTTP to Brave Search (tests). Defaults to the global `fetch`. */
  braveFetch?: typeof globalThis.fetch;
  /** Outbound HTTP to TypeSafe (tests). Defaults to the global `fetch`. */
  typesafeFetch?: typeof globalThis.fetch;
  /** Outbound HTTP to the open web (tests). Defaults to a fetch reaching public addresses only. */
  webFetch?: WebFetch;
  /** Replaces the Hindsight client (tests). */
  hindsight?: HindsightClient;
  /** Runs the background work (memory, cleanups) on a timer. Off in tests. */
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
 * Composition root of Artemis: an assistant each account talks with. Claude answers, with the
 * tools Artemis runs (the web through Exa, a sandbox on E2B), remembers through Hindsight,
 * shows pictures found by Brave Search, and lets TypeSafe pick the effort of Auto answers: outside
 * services administrators set in its settings.
 * Conversations and their files are each account's own, the files on the core storage.
 *
 * `stop` ends the answers being written (each saves what it wrote) and the background work.
 */
export function createArtemisApp({
  database,
  config,
  logger,
  fetch,
  storage,
  anthropicFetch,
  exaFetch,
  braveFetch,
  typesafeFetch,
  webFetch,
  hindsight = createHindsightClient(),
  background = false,
}: ArtemisAppOptions) {
  const log = logger ?? createSilentLogger();
  const settingsService = createServiceSettingsService({
    credentials: createServiceCredentialRepository(database),
  });
  settingsService.seed(config.serviceSeeds);

  const conversations = createConversationRepository(database);
  const messages = createMessageRepository(database);
  const interrupted = messages.failRunning(INTERRUPTED_ANSWER_ERROR);
  if (interrupted > 0) log.warn({ count: interrupted }, 'Answers were interrupted by a restart.');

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
      await memoryService.forgetDeletedAccount(accountId);
    },
  });

  const turns = createTurnRegistry();
  const preferencesService = createPreferencesService({
    preferences: createAccountPreferenceRepository(database),
  });
  const fileService = createConversationFileService({
    files: createConversationFileRepository(database),
    storage: storage ?? platform.storage,
    logger: log,
  });
  const projects = createProjectRepository(database);
  const projectService = createProjectService({
    projects,
    files: createProjectFileRepository(database),
    conversations,
    storage: storage ?? platform.storage,
    logger: log,
  });
  const sandboxService = createSandboxService({
    client: createE2bSandboxClient(),
    settings: settingsService,
    logger: log,
  });
  const memoryService = createMemoryService({
    hindsight,
    settings: settingsService,
    preferences: preferencesService,
    conversations,
    messages,
    active: createActiveConversationRepository(database),
    projects,
    turns,
    logger: log,
  });
  const conversationService = createConversationService({
    conversations,
    messages,
    files: fileService,
    turns,
    sandboxes: sandboxService,
    memory: memoryService,
    projects: projectService,
  });
  const effortService = createEffortService({
    typesafe: createTypesafeClient({ fetch: typesafeFetch }),
    settings: settingsService,
    files: fileService,
    logger: log,
  });
  const turnService = createTurnService({
    conversations,
    messages,
    projects: projectService,
    files: fileService,
    preferences: preferencesService,
    settings: settingsService,
    memory: memoryService,
    effort: effortService,
    sandboxes: sandboxService,
    anthropic: createAnthropicClient({ fetch: anthropicFetch }),
    exa: createExaClient({ logger: log, fetch: exaFetch }),
    turns,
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
    every(MEMORY_SWEEP_INTERVAL_MS, () => memoryService.memorizeIdle(), 'Memorizing conversations');
    every(
      MEMORY_SWEEP_INTERVAL_MS,
      () => memoryService.consolidateNightly(),
      'Consolidating memory',
    );
    every(CLEANUP_INTERVAL_MS, () => fileService.sweepUnlinked(), 'Dropping unused attachments');
    every(CLEANUP_INTERVAL_MS, () => visualsService.sweep(), 'Dropping stale web lookups');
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
      createVisualsRoutes({ visualsService, requirePermissions: platform.requirePermissions }),
    ],
    webClient: config.webRoot
      ? { root: config.webRoot, serverPrefixes: ['/api/', '/.well-known/'] }
      : undefined,
    logger,
  });

  return {
    app,
    /** Ends the answers being written and the background work. */
    stop(): Promise<void> {
      for (const timer of timers) clearInterval(timer);
      return turns.stopAll();
    },
  };
}
