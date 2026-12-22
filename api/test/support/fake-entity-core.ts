import {
  CORE_API_PATHS,
  defineEntityType,
  type Entity,
  type EntityTypeDefinition,
  type EntityTypeProvider,
  type ProviderSummary,
} from '@ismou-workspace/contracts';
import { Hono } from 'hono';
import { z } from 'zod';

const permissionMessages = (label: string) => ({ label, description: label });

const messagesOf = (name: string, plural: string) => ({
  name,
  plural,
  permissions: {
    read: permissionMessages('See'),
    write: permissionMessages('Change'),
    send: permissionMessages('Send'),
    share: permissionMessages('Share'),
  },
  operations: {},
});

/** A calendar's events: no files. */
export const EVENT_TYPE: EntityTypeDefinition = defineEntityType({
  id: 'calendar.event',
  version: 1,
  parent: null,
  titleFields: ['title'],
  data: z.object({ title: z.string(), start: z.string(), end: z.string() }),
  permissions: { read: null, write: 'read', share: 'write' },
  operations: { list: 'read', read: 'read', create: 'write', update: 'write', delete: 'write' },
  messages: { en: messagesOf('Event', 'Events'), fr: messagesOf('Événement', 'Événements') },
});

/** A drive's items: files, their bytes read by `content`. */
export const ITEM_TYPE: EntityTypeDefinition = defineEntityType({
  id: 'drive.item',
  version: 1,
  parent: null,
  titleFields: ['name'],
  data: z.object({ name: z.string(), contentType: z.string(), size: z.number() }),
  permissions: { read: null, write: 'read', share: 'write' },
  operations: { list: 'read', read: 'read', content: 'read' },
  file: {
    operation: 'content',
    nameField: 'name',
    contentTypeField: 'contentType',
    sizeField: 'size',
  },
  messages: { en: messagesOf('Item', 'Items'), fr: messagesOf('Élément', 'Éléments') },
});

/** What an outbox's operations take: plain words, the provider fills the rest. */
const WordsInput = z.object({
  to: z.array(z.string()).describe('Who it goes to.'),
  subject: z.string(),
  text: z.string(),
});

/** An outbox: it writes drafts and sends messages through operations of its own (`send` is a permission). */
export const OUTBOX_TYPE: EntityTypeDefinition = defineEntityType({
  id: 'post.outbox',
  version: 1,
  parent: null,
  titleFields: ['address'],
  data: z.object({ address: z.string() }),
  permissions: { read: null, write: 'read', send: 'write', share: 'send' },
  operations: {
    list: 'read',
    read: 'read',
    create: 'write',
    'write-draft': 'write',
    'send-message': 'send',
    peek: 'read',
  },
  inputs: { 'write-draft': WordsInput, 'send-message': WordsInput },
  messages: {
    en: {
      ...messagesOf('Outbox', 'Outboxes'),
      operations: { 'write-draft': 'Save a draft', 'send-message': 'Send a message' },
    },
    fr: messagesOf('Boîte d’envoi', 'Boîtes d’envoi'),
  },
});

const providerOf = (id: string, name: string, type: EntityTypeDefinition): EntityTypeProvider => ({
  id,
  name,
  url: `http://localhost:4700/${id}`,
  iconUrl: `http://localhost:4700/${id}/icon.svg`,
  operations: Object.keys(type.operations),
  consented: true,
});

/** A call the fake core was sent. */
export interface EntityCall {
  method: string;
  path: string;
  search: string;
  body: unknown;
}

/**
 * The core's entities as Artemis reaches them, in memory: types, who provides them, the
 * entities (their files' bytes too), and every call made. A test changes `state` to have the
 * core refuse, a provider be unavailable, or a type be gone.
 */
export function createFakeEntityCore() {
  const state = {
    types: [EVENT_TYPE, ITEM_TYPE, OUTBOX_TYPE],
    providers: [
      { type: EVENT_TYPE.id, provider: providerOf('calendar', 'Calendar', EVENT_TYPE) },
      { type: ITEM_TYPE.id, provider: providerOf('drive', 'Drive', ITEM_TYPE) },
      { type: OUTBOX_TYPE.id, provider: providerOf('post', 'Post', OUTBOX_TYPE) },
    ],
    entities: [] as Entity[],
    /** A file entity's bytes, by its id. */
    contents: new Map<string, { contentType: string; bytes: Uint8Array }>(),
    /** Providers answering nothing now: their entities are missing from lists. */
    unavailable: new Set<string>(),
    /** A status every entity call is refused with (`401` once signed out), or none. */
    refuse: undefined as { status: number; message: string } | undefined,
    calls: [] as EntityCall[],
  };

  const summaryOf = (providerId: string, typeId: string): ProviderSummary => {
    const entry = state.providers.find(
      ({ type, provider }) => type === typeId && provider.id === providerId,
    );
    const provider = entry?.provider ?? providerOf(providerId, providerId, EVENT_TYPE);
    return { ...provider, available: !state.unavailable.has(providerId) };
  };

  const find = (params: Record<string, string>) =>
    state.entities.find(
      (entity) =>
        entity.type === params.type &&
        entity.providerId === params.providerId &&
        entity.ownerId === params.ownerId &&
        entity.id === params.entityId,
    );

  const routes = new Hono()
    .use(async (context, next) => {
      const url = new URL(context.req.url);
      const body = context.req.header('content-type')?.includes('json')
        ? await context.req.raw.clone().json()
        : undefined;
      state.calls.push({
        method: context.req.method,
        path: url.pathname,
        search: url.search,
        body,
      });
      if (state.refuse && url.pathname.startsWith('/api/entit')) {
        return context.json(
          { error: { message: state.refuse.message } },
          state.refuse.status as 401,
        );
      }
      return next();
    })
    .get(CORE_API_PATHS.entityProviders, (context) => context.json({ providers: state.providers }))
    .get(CORE_API_PATHS.entityTypes, (context) => context.json({ types: state.types }))
    .get(CORE_API_PATHS.entities, (context) => {
      const type = context.req.param('type');
      const search = context.req.query('search')?.toLowerCase();
      const providers = state.providers
        .filter((entry) => entry.type === type)
        .map((entry) => summaryOf(entry.provider.id, type));
      const entities = state.entities.filter(
        (entity) =>
          entity.type === type &&
          !state.unavailable.has(entity.providerId) &&
          (!search || JSON.stringify(entity.data).toLowerCase().includes(search)),
      );
      return context.json({ providers, entities });
    })
    .get(CORE_API_PATHS.entityOperation, (context) => {
      const entity = find(context.req.param());
      const content = entity && state.contents.get(entity.id);
      if (!content) return context.json({ error: { message: 'No such entity.' } }, 404);
      return context.body(content.bytes.slice().buffer, 200, {
        'content-type': content.contentType,
      });
    })
    .get(CORE_API_PATHS.entity, (context) => {
      const entity = find(context.req.param());
      if (!entity) return context.json({ error: { message: 'No such entity.' } }, 404);
      return context.json({ provider: summaryOf(entity.providerId, entity.type), entity });
    })
    .patch(CORE_API_PATHS.entity, async (context) => {
      const entity = find(context.req.param());
      if (!entity) return context.json({ error: { message: 'No such entity.' } }, 404);
      entity.data = await context.req.json();
      return context.json({ provider: summaryOf(entity.providerId, entity.type), entity });
    })
    .delete(CORE_API_PATHS.entity, (context) => {
      const entity = find(context.req.param());
      if (!entity) return context.json({ error: { message: 'No such entity.' } }, 404);
      state.entities = state.entities.filter((each) => each !== entity);
      return context.body(null, 204);
    })
    .post(CORE_API_PATHS.entityOperation, (context) => {
      const { operation } = context.req.param();
      return context.json({ done: operation });
    })
    .post(CORE_API_PATHS.providerEntities, async (context) => {
      const { type, providerId } = context.req.param();
      const id = `created-${state.entities.length + 1}`;
      // A multipart creation uploads a file: its data describes it, its bytes are kept.
      let data: unknown;
      if (context.req.header('content-type')?.startsWith('multipart/')) {
        const file = (await context.req.formData()).get('file') as File;
        const bytes = new Uint8Array(await file.arrayBuffer());
        const contentType = file.type || 'application/octet-stream';
        state.contents.set(id, { contentType, bytes });
        data = { name: file.name, contentType, size: file.size };
      } else {
        data = await context.req.json();
      }
      const entity: Entity = {
        type,
        providerId,
        ownerId: 'owner',
        id,
        parent: null,
        url: null,
        createdAt: null,
        updatedAt: null,
        data,
        access: { permissions: ['read', 'write', 'share'], via: null },
      };
      state.entities.push(entity);
      return context.json({ provider: summaryOf(providerId, type), entity }, 201);
    });

  /** An entity the account owns, at `providerId`. */
  const add = (
    type: EntityTypeDefinition,
    providerId: string,
    ownerId: string,
    id: string,
    data: unknown,
  ): Entity => {
    const entity: Entity = {
      type: type.id,
      providerId,
      ownerId,
      id,
      parent: null,
      url: null,
      createdAt: null,
      updatedAt: null,
      data,
      access: { permissions: ['read', 'write', 'share'], via: null },
    };
    state.entities.push(entity);
    return entity;
  };

  return { state, routes, add };
}

export type FakeEntityCore = ReturnType<typeof createFakeEntityCore>;
