import {
  type CoreStorageClient,
  createPlatform,
  type PlatformConfig,
} from '@ismou-workspace/app-server';
import { ARTEMIS_TOPICS } from '@ismou-workspace/artemis-contracts';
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
import { createConversationStarter } from './modules/chat/conversation-starter';
import { createModelTasks } from './modules/chat/model-tasks';
import { createTurnRoutes } from './modules/chat/turn.routes';
import { createTurnService, INTERRUPTED_ANSWER_ERROR } from './modules/chat/turn.service';
import { createTurnRegistry } from './modules/chat/turn-registry';
import { createCompactionRepository } from './modules/compaction/compaction.repository';
import { createCompactionRoutes } from './modules/compaction/compaction.routes';
import { createCompactionService } from './modules/compaction/compaction.service';
import { createConversationRepository } from './modules/conversations/conversation.repository';
import { createConversationRoutes } from './modules/conversations/conversation.routes';
import { createConversationService } from './modules/conversations/conversation.service';
import { createMessageRepository } from './modules/conversations/message.repository';
import { createRawMessageRoutes } from './modules/developer/raw-message.routes';
import { createRawMessageService } from './modules/developer/raw-message.service';
import { createDictationRoutes } from './modules/dictation/dictation.routes';
import { createDictationService } from './modules/dictation/dictation.service';
import { createEntityGateway } from './modules/entities/entity.gateway';
import { createEntityCatalogService } from './modules/entities/entity-catalog';
import { createConversationFileRepository } from './modules/files/conversation-file.repository';
import { createConversationFileRoutes } from './modules/files/conversation-file.routes';
import { createConversationFileService } from './modules/files/conversation-file.service';
import { createMeliousGateway } from './modules/melious/melious.gateway';
import { createMemoryRoutes } from './modules/memory/memory.routes';
import { createMemoryService } from './modules/memory/memory.service';
import { createMemoryFileRepository } from './modules/memory/memory-file.repository';
import { createLanguageEngine } from './modules/models/language-engine';
import { createModelRoutes } from './modules/models/model.routes';
import { createModelCatalog } from './modules/models/model-catalog';
import { createModelSelectionRepository } from './modules/models/model-selection.repository';
import { AnthropicProvider } from './modules/models/providers/anthropic.provider';
import { MeliousProvider } from './modules/models/providers/melious.provider';
import { MistralProvider } from './modules/models/providers/mistral.provider';
import { OpenAiProvider } from './modules/models/providers/openai.provider';
import { createReasoningRouter } from './modules/models/reasoning-router';
import { createTypeSafeGateway } from './modules/models/typesafe.gateway';
import { createOpenAiGateway } from './modules/openai/openai.gateway';
import { createAccountPreferenceRepository } from './modules/preferences/account-preference.repository';
import { createPreferencesRoutes } from './modules/preferences/preferences.routes';
import { createPreferencesService } from './modules/preferences/preferences.service';
import { createDormiceGateway } from './modules/sandbox/dormice.gateway';
import { createSandboxService } from './modules/sandbox/sandbox.service';
import { createMessageSearchRepository } from './modules/search/message-search.repository';
import { createSearchRoutes } from './modules/search/search.routes';
import { createSearchService } from './modules/search/search.service';
import { createServiceKeyRepository } from './modules/settings/service-key.repository';
import { createServiceSettingsRoutes } from './modules/settings/service-settings.routes';
import { createServiceSettingsService } from './modules/settings/service-settings.service';
import { createSkillRoutes } from './modules/skills/skill.routes';
import { createSkillService } from './modules/skills/skill.service';
import { createSkillListRepository } from './modules/skills/skill-list.repository';
import { createVisualsRoutes } from './modules/visuals/visuals.routes';
import { createVisualsService } from './modules/visuals/visuals.service';
import { createWebLookupRepository } from './modules/visuals/web-lookup.repository';
import { createWebPictureRepository } from './modules/visuals/web-picture.repository';
import { createBraveGateway } from './modules/web/brave.gateway';
import { createBraveKeys } from './modules/web/brave-keys';
import { createExaGateway } from './modules/web/exa.gateway';
import { createPublicWebGateway, type WebFetch } from './modules/web/public-web.gateway';
import { createWebService } from './modules/web/web.service';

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
  /** Outbound HTTP to Melious (tests). Defaults to the global `fetch`. */
  meliousFetch?: typeof globalThis.fetch;
  mistralFetch?: typeof globalThis.fetch;
  /** Outbound HTTP to Brave Search (tests). Defaults to the global `fetch`. */
  braveFetch?: typeof globalThis.fetch;
  /** Outbound HTTP to Exa (tests). */
  exaFetch?: typeof globalThis.fetch;
  /** Outbound HTTP to TypeSafe AI (tests). */
  typesafeFetch?: typeof globalThis.fetch;
  /** Outbound HTTP to Anthropic (tests). */
  anthropicFetch?: typeof globalThis.fetch;
  /** Outbound HTTP to Dormice (tests). */
  dormiceFetch?: typeof globalThis.fetch;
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
 * Composition root of Artemis: one assistant each account talks with, in its main conversation and in
 * side conversations. Melious answers and runs hosted tools, Artemis runs its own tools (memory,
 * and pictures OpenAI draws), Brave Search finds pictures and products, and OpenAI or Melious
 * writes what people dictate. Conversations, their files, memory and skills are each account's own, the files and the
 * memory on the core storage.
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
  meliousFetch,
  mistralFetch,
  braveFetch,
  exaFetch,
  typesafeFetch,
  openaiFetch,
  anthropicFetch,
  dormiceFetch,
  webFetch,
  background = false,
}: ArtemisAppOptions) {
  const log = logger ?? createSilentLogger();
  const selections = createModelSelectionRepository(database);
  const settingsService = createServiceSettingsService({
    keys: createServiceKeyRepository(database, secrets),
    selections,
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
      preferencesService.forget(accountId);
      entityCatalog.forget(accountId);
      await memoryService.forgetAll(accountId);
      // Their skills go with their computer.
      skillService.forget(accountId);
      await sandboxService.destroy(accountId);
    },
  });

  const models = createModelCatalog({
    providers: [
      new MeliousProvider(meliousFetch),
      new MistralProvider(mistralFetch),
      new OpenAiProvider(openaiFetch),
      new AnthropicProvider(anthropicFetch),
    ],
    settings: settingsService,
    selections,
  });
  const engine = createLanguageEngine({ models });
  const reasoning = createReasoningRouter({
    models,
    settings: settingsService,
    typesafe: createTypeSafeGateway({ fetch: typesafeFetch }),
    logger: log,
  });
  const tasks = createModelTasks({ engine });
  const meliousGateway = createMeliousGateway({ fetch: meliousFetch });
  const openai = createOpenAiGateway({ fetch: openaiFetch });
  const sandboxService = createSandboxService({
    dormice: createDormiceGateway({ fetch: dormiceFetch }),
    settings: settingsService,
  });
  const skillService = createSkillService({
    sandbox: sandboxService,
    lists: createSkillListRepository(database),
    logger: log,
  });
  const braveGateway = createBraveGateway({ fetch: braveFetch });
  const braveKeys = createBraveKeys({ settings: settingsService, logger: log });
  const publicWeb = createPublicWebGateway({ fetch: webFetch });
  const webService = createWebService({
    settings: settingsService,
    models,
    melious: meliousGateway,
    brave: braveGateway,
    braveKeys,
    exa: createExaGateway({ fetch: exaFetch }),
    web: publicWeb,
  });
  const conversationStarter = createConversationStarter({ conversations, models });
  const turns = createTurnRegistry({
    // An answer no page saw end is unread, until a page shows its conversation.
    onEnd: ({ conversationId, messageId }, { followed, status }) => {
      if (!followed) conversations.update(conversationId, { unread: true });
      // Only a complete turn is compacted, once it is no longer running: a stopped or failed one
      // waits for the next full turn.
      if (status !== 'complete') return;
      try {
        compaction.schedule({
          conversationId,
          leafId: messageId,
          model: conversations.find(conversationId)?.model ?? null,
        });
      } catch (error) {
        log.error({ err: error, conversationId }, 'Compaction could not be scheduled.');
      }
    },
  });
  const preferencesService = createPreferencesService({
    preferences: createAccountPreferenceRepository(database),
  });
  const memoryService = createMemoryService({
    files: createMemoryFileRepository(database),
    storage: storage ?? platform.storage,
    logger: log,
  });
  const fileService = createConversationFileService({
    files: createConversationFileRepository(database),
    storage: storage ?? platform.storage,
    sandbox: sandboxService,
    logger: log,
  });
  const compaction = createCompactionService({
    chunks: createCompactionRepository(database),
    messages,
    summarizer: tasks,
    turns,
    logger: log,
    // The skills the assistant is told of are read again as the context is written anew.
    onCompacted: async (conversationId) => {
      const accountId = conversations.find(conversationId)?.accountId;
      if (accountId) await skillService.refresh(accountId);
    },
  });
  const conversationService = createConversationService({
    conversations,
    messages,
    files: fileService,
    turns,
    compaction,
  });
  const entities = createEntityGateway({ core: platform.core });
  const entityCatalog = createEntityCatalogService({ entities, logger: log });
  const turnService = createTurnService({
    conversations,
    messages,
    compaction,
    files: fileService,
    preferences: preferencesService,
    settings: settingsService,
    memory: memoryService,
    sandbox: sandboxService,
    web: webService,
    skills: skillService,
    openai,
    engine,
    reasoning,
    tasks,
    models,
    meliousGateway,
    starter: conversationStarter,
    turns,
    entities,
    catalog: entityCatalog,
    logger: log,
  });
  const visualsService = createVisualsService({
    brave: braveGateway,
    braveKeys,
    web: publicWeb,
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
    melious: meliousGateway,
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
      createModelRoutes({ models, requireAdministrator: platform.requireAdministrator }),
      createPreferencesRoutes({
        preferencesService,
        requirePermissions: platform.requirePermissions,
      }),
      createConversationRoutes({
        conversationService,
        conversationStarter,
        requirePermissions: platform.requirePermissions,
      }),
      createCompactionRoutes({
        conversationService,
        compaction,
        preferencesService,
        requirePermissions: platform.requirePermissions,
        requireAdministrator: platform.requireAdministrator,
      }),
      createRawMessageRoutes({
        conversationService,
        rawMessageService: createRawMessageService({
          messages,
          files: fileService,
          settings: settingsService,
        }),
        preferencesService,
        requirePermissions: platform.requirePermissions,
        requireAdministrator: platform.requireAdministrator,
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
    /** Ends the answers being written and the background work. */
    stop(): Promise<void> {
      for (const timer of timers) clearInterval(timer);
      return turns.stopAll();
    },
  };
}
