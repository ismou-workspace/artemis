import type { AppSession, Platform } from '@ismou-workspace/app-server';
import {
  ApiErrorBodySchema,
  CORE_API_PATHS,
  ENTITY_PARAMS,
  type EntityList,
  EntityListSchema,
  type EntityPointer,
  type EntityProviderList,
  EntityProviderListSchema,
  type EntityRef,
  type EntityResult,
  EntityResultSchema,
  type EntityTypeDefinition,
  EntityTypeListSchema,
  fillPath,
  formatOwnedId,
  formatPointer,
} from '@ismou-workspace/contracts';
import { HTTPException } from 'hono/http-exception';
import type { z } from 'zod';

/** Why the core (or a provider through it) refused a call: its status and what it said. */
export class EntityCallError extends Error {
  /** The core's status; 401 once the person is signed out. */
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** A file entity's bytes, as its provider answered them. */
export interface EntityContent {
  content: Uint8Array;
  contentType: string;
}

/**
 * What the core said in a refusal (the platform's `ApiErrorBody`, a provider's message passed
 * on), or a plain one: Melious reads it to fix its input or tell the person.
 */
async function refusalOf(response: Response): Promise<EntityCallError> {
  const body = ApiErrorBodySchema.safeParse(await response.json().catch(() => undefined));
  return new EntityCallError(
    response.status,
    body.success && body.data.error.message
      ? body.data.error.message
      : `The core answered ${response.status}.`,
  );
}

const entityPath = ({ type, providerId, ownerId, id }: EntityRef) =>
  fillPath(CORE_API_PATHS.entity, { type, providerId, ownerId, entityId: id });

function withParams(path: string, params: Record<string, string | undefined>): string {
  const search = new URLSearchParams(
    Object.entries(params).filter((entry): entry is [string, string] => entry[1] !== undefined),
  );
  return search.size > 0 ? `${path}?${search}` : path;
}

const viaParam = (via: EntityPointer | null | undefined) => ({
  [ENTITY_PARAMS.via]: via ? formatPointer(via) : undefined,
});

export interface EntityGatewayOptions {
  core: Pick<Platform['core'], 'forAccount'>;
}

/**
 * The core's entities, for the account of an app session (its token renewed when refused): the
 * types, who provides them, and the entities themselves. Every refusal throws an
 * `EntityCallError`, a person signed out included (401).
 */
export function createEntityGateway({ core }: EntityGatewayOptions) {
  async function send(session: AppSession, path: string, init: RequestInit = {}) {
    let response: Response;
    try {
      response = await core.forAccount(session, path, init);
    } catch (error) {
      if (error instanceof HTTPException) throw new EntityCallError(error.status, error.message);
      throw error;
    }
    if (!response.ok) throw await refusalOf(response);
    return response;
  }

  async function json<Schema extends z.ZodType>(
    session: AppSession,
    path: string,
    schema: Schema,
    init: RequestInit = {},
  ): Promise<z.output<Schema>> {
    const response = await send(session, path, init);
    const parsed = schema.safeParse(await response.json().catch(() => undefined));
    if (!parsed.success) throw new EntityCallError(502, 'The core answered off contract.');
    return parsed.data;
  }

  const jsonBody = (method: string, body: unknown): RequestInit => ({
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

  return {
    async types(session: AppSession): Promise<EntityTypeDefinition[]> {
      return (await json(session, CORE_API_PATHS.entityTypes, EntityTypeListSchema)).types;
    },

    async providers(session: AppSession): Promise<EntityProviderList['providers']> {
      return (await json(session, CORE_API_PATHS.entityProviders, EntityProviderListSchema))
        .providers;
    },

    /** Every entity of the type the account reaches; `params` (a `search`) go on to the providers. */
    list(
      session: AppSession,
      type: string,
      params: Record<string, string | undefined>,
    ): Promise<EntityList> {
      const path = withParams(fillPath(CORE_API_PATHS.entities, { type }), params);
      return json(session, path, EntityListSchema);
    },

    read(session: AppSession, ref: EntityRef, via: EntityPointer | null): Promise<EntityResult> {
      return json(session, withParams(entityPath(ref), viaParam(via)), EntityResultSchema);
    },

    create(
      session: AppSession,
      { type, providerId }: Pick<EntityRef, 'type' | 'providerId'>,
      data: unknown,
      parent: { ownerId: string; id: string } | null,
      via: EntityPointer | null,
    ): Promise<EntityResult> {
      const path = withParams(fillPath(CORE_API_PATHS.providerEntities, { type, providerId }), {
        ...viaParam(via),
        [ENTITY_PARAMS.parent]: parent ? formatOwnedId(parent) : undefined,
      });
      return json(session, path, EntityResultSchema, jsonBody('POST', data));
    },

    /** Creates an entity from a form, for the providers taking one (a draft with its files). */
    createForm(
      session: AppSession,
      { type, providerId }: Pick<EntityRef, 'type' | 'providerId'>,
      form: FormData,
      parent: { ownerId: string; id: string } | null,
      via: EntityPointer | null,
    ): Promise<EntityResult> {
      const path = withParams(fillPath(CORE_API_PATHS.providerEntities, { type, providerId }), {
        ...viaParam(via),
        [ENTITY_PARAMS.parent]: parent ? formatOwnedId(parent) : undefined,
      });
      return json(session, path, EntityResultSchema, { method: 'POST', body: form });
    },

    /** Runs an operation of the entity (POST): a form, or JSON; the provider's answer, parsed. */
    async operate(
      session: AppSession,
      ref: EntityRef,
      operation: string,
      body: FormData | Record<string, unknown>,
      via: EntityPointer | null,
    ): Promise<unknown> {
      const path = withParams(
        fillPath(CORE_API_PATHS.entityOperation, {
          type: ref.type,
          providerId: ref.providerId,
          ownerId: ref.ownerId,
          entityId: ref.id,
          operation,
        }),
        viaParam(via),
      );
      const response = await send(
        session,
        path,
        body instanceof FormData ? { method: 'POST', body } : jsonBody('POST', body),
      );
      return response.json().catch(() => null);
    },

    update(
      session: AppSession,
      ref: EntityRef,
      data: unknown,
      via: EntityPointer | null,
    ): Promise<EntityResult> {
      const path = withParams(entityPath(ref), viaParam(via));
      return json(session, path, EntityResultSchema, jsonBody('PATCH', data));
    },

    async delete(session: AppSession, ref: EntityRef, via: EntityPointer | null): Promise<void> {
      await send(session, withParams(entityPath(ref), viaParam(via)), { method: 'DELETE' });
    },

    /**
     * The bytes an operation of the entity answers (a file's content), `maxBytes` at most: past
     * it, `undefined`.
     */
    async content(
      session: AppSession,
      ref: EntityRef,
      operation: string,
      via: EntityPointer | null,
      maxBytes: number,
    ): Promise<EntityContent | undefined> {
      const path = withParams(
        fillPath(CORE_API_PATHS.entityOperation, {
          type: ref.type,
          providerId: ref.providerId,
          ownerId: ref.ownerId,
          entityId: ref.id,
          operation,
        }),
        viaParam(via),
      );
      const response = await send(session, path, { headers: { accept: '*/*' } });
      const declared = Number(response.headers.get('content-length'));
      if (Number.isFinite(declared) && declared > maxBytes) {
        await response.body?.cancel();
        return undefined;
      }
      const reader = response.body?.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (reader) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > maxBytes) {
          await reader.cancel();
          return undefined;
        }
        chunks.push(value);
      }
      const content = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        content.set(chunk, offset);
        offset += chunk.byteLength;
      }
      return {
        content,
        contentType: response.headers.get('content-type') ?? 'application/octet-stream',
      };
    },
  };
}

export type EntityGateway = ReturnType<typeof createEntityGateway>;
