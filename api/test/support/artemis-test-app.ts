import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import type { CoreStorageClient } from '@ismou-workspace/app-server';
import { createTestAppSession, createTestCore } from '@ismou-workspace/app-server/testing';
import {
  ARTEMIS_API_PATHS,
  type Conversation,
  type EffortLevel,
  TURN_EVENT_NAME,
  type TurnEvent,
  type TurnInput,
  type TurnStarted,
} from '@ismou-workspace/artemis-contracts';
import { fillPath, type StoredFile } from '@ismou-workspace/contracts';
import { IN_MEMORY_DATABASE } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import { artemisPlatformConfig, createArtemisApp } from '../../src/artemis.app';
import { loadArtemisConfig } from '../../src/artemis.config';
import { openArtemisDatabase } from '../../src/database/artemis-database';
import type { HindsightClient, Retained } from '../../src/modules/memory/hindsight.client';
import type { WebFetch, WebResponse } from '../../src/modules/visuals/public-web.gateway';

export const PUBLIC_URL = 'http://localhost:4600';
export const CORE_URL = 'http://localhost:4000';

export const ADA = { id: '0a7d3c52-6f1e-4b8a-9c2d-1e4f5a6b7c8d', name: 'Ada Lovelace' };
export const GRACE = { id: '5c1e9b7a-2d4f-4e6a-8b0c-9d8e7f6a5b4c', name: 'Grace Hopper' };

/** A block of Claude's message, as the fake Claude writes it. */
export type ScriptedBlock =
  | { type: 'text'; text: string }
  | { type: 'thinking'; thinking: string }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> };

/** One message the fake Claude answers with. */
export interface ScriptedMessage {
  blocks: ScriptedBlock[];
  stopReason?: 'end_turn' | 'tool_use' | 'max_tokens' | 'refusal';
  /** Holds the stream after its first block until this settles (a test stopping it). */
  hold?: Promise<void>;
}

/** The server-sent events of a Claude message, as the Messages API streams them. */
function messageEvents({ blocks, stopReason = 'end_turn' }: ScriptedMessage, model: string) {
  const events: [string, unknown][] = [
    [
      'message_start',
      {
        type: 'message_start',
        message: {
          id: `msg_${randomUUID()}`,
          type: 'message',
          role: 'assistant',
          model,
          content: [],
          stop_reason: null,
          stop_sequence: null,
          usage: { input_tokens: 10, output_tokens: 0 },
        },
      },
    ],
  ];
  blocks.forEach((block, index) => {
    if (block.type === 'text') {
      events.push([
        'content_block_start',
        {
          type: 'content_block_start',
          index,
          content_block: { type: 'text', text: '', citations: null },
        },
      ]);
      events.push([
        'content_block_delta',
        { type: 'content_block_delta', index, delta: { type: 'text_delta', text: block.text } },
      ]);
    } else if (block.type === 'thinking') {
      events.push([
        'content_block_start',
        {
          type: 'content_block_start',
          index,
          content_block: { type: 'thinking', thinking: '', signature: '' },
        },
      ]);
      events.push([
        'content_block_delta',
        {
          type: 'content_block_delta',
          index,
          delta: { type: 'thinking_delta', thinking: block.thinking },
        },
      ]);
      events.push([
        'content_block_delta',
        {
          type: 'content_block_delta',
          index,
          delta: { type: 'signature_delta', signature: `signature-${index}` },
        },
      ]);
    } else {
      events.push([
        'content_block_start',
        {
          type: 'content_block_start',
          index,
          content_block: { type: 'tool_use', id: block.id, name: block.name, input: {} },
        },
      ]);
      events.push([
        'content_block_delta',
        {
          type: 'content_block_delta',
          index,
          delta: { type: 'input_json_delta', partial_json: JSON.stringify(block.input) },
        },
      ]);
    }
    events.push(['content_block_stop', { type: 'content_block_stop', index }]);
  });
  events.push([
    'message_delta',
    {
      type: 'message_delta',
      delta: { stop_reason: stopReason, stop_sequence: null },
      usage: { output_tokens: 20 },
    },
  ]);
  events.push(['message_stop', { type: 'message_stop' }]);
  return events;
}

/** The fake Claude: it answers each request with the next scripted message. */
function createFakeClaude() {
  const state = {
    script: [] as ScriptedMessage[],
    /** The body of every request of an answer, in order. */
    requests: [] as Record<string, unknown>[],
    title: 'Analytical engines' as string | undefined,
    /** Whether Claude refuses Artemis's key. */
    refuses: false,
  };

  const fetch = (async (_input, init) => {
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    const signal = init?.signal ?? undefined;
    if (state.refuses) {
      return Response.json(
        { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } },
        { status: 401 },
      );
    }
    if (!body.stream) {
      // Naming the conversation.
      return Response.json({
        id: 'msg_title',
        type: 'message',
        role: 'assistant',
        model: body.model,
        content: state.title ? [{ type: 'text', text: state.title, citations: null }] : [],
        stop_reason: 'end_turn',
        stop_sequence: null,
        usage: { input_tokens: 5, output_tokens: 3 },
      });
    }
    state.requests.push(body);
    const message = state.script.shift() ?? { blocks: [{ type: 'text', text: 'Done.' }] };
    const encoder = new TextEncoder();
    const events = messageEvents(message, String(body.model));
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const abort = () => controller.error(new DOMException('Aborted', 'AbortError'));
        signal?.addEventListener('abort', abort, { once: true });
        let held = false;
        for (const [name, data] of events) {
          if (signal?.aborted) return;
          controller.enqueue(encoder.encode(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`));
          if (!held && message.hold && name === 'content_block_stop') {
            held = true;
            await message.hold;
            if (signal?.aborted) return;
          }
        }
        signal?.removeEventListener('abort', abort);
        controller.close();
      },
    });
    return new Response(stream, { headers: { 'content-type': 'text/event-stream' } });
  }) as typeof globalThis.fetch;

  return { state, fetch };
}

/** The core storage, in memory. */
function createMemoryStorage() {
  const files = new Map<string, { blob: Blob; type: string }>();
  const storage: Pick<CoreStorageClient, 'upload' | 'read' | 'delete'> = {
    async upload({ file }) {
      const id = randomUUID();
      const type = file.type || 'application/octet-stream';
      files.set(id, { blob: file, type });
      return { id, contentType: type, size: file.size, visibility: 'private' } as StoredFile;
    },
    async read(fileId) {
      const file = files.get(fileId);
      if (!file) throw new HTTPException(404, { message: 'File not found.' });
      return new Response(file.blob, {
        headers: { 'content-type': file.type, 'content-length': String(file.blob.size) },
      });
    },
    async delete(fileId) {
      files.delete(fileId);
    },
  };
  return { files, storage };
}

/** A response of the open web, for the fake web. */
function webResponse(
  status: number,
  body: Uint8Array<ArrayBuffer>,
  headers: Record<string, string>,
): WebResponse {
  const response = new Response(status === 204 ? null : body, { status, headers });
  return {
    ok: response.ok,
    status: response.status,
    headers: response.headers,
    body: response.body,
  };
}

/** A page or picture of the fake web; a redirect with `status` and `location`. */
export interface WebPage {
  type: string;
  body: Uint8Array<ArrayBuffer>;
  status?: number;
  location?: string;
}

export interface ArtemisTestOptions {
  /** The services the environment names (each one's key or address), set from the start. */
  services?: {
    anthropic?: boolean;
    exa?: boolean;
    brave?: boolean;
    typesafe?: boolean;
    hindsight?: boolean;
  };
}

/** The address of the fake Hindsight. */
export const HINDSIGHT_URL = 'https://memory.example.com';

/**
 * Hindsight, in memory: what it was given (transcripts, bank templates, consolidations), what it
 * recalls and answers, and failing every call when told.
 */
export function createFakeHindsight() {
  const state = {
    retained: [] as { bankId: string; retained: Retained }[],
    templates: [] as string[],
    consolidated: [] as string[],
    /** Banks of the server, Artemis's and others'. */
    banks: new Set<string>(),
    recalled: ['Ada likes engines.'],
    answer: 'Ada works on the Analytical Engine.',
    fails: false,
  };
  const reached = () => {
    if (state.fails) throw new Error('Hindsight is down.');
  };
  const client: HindsightClient = {
    async recall() {
      reached();
      return state.recalled;
    },
    async reflect() {
      reached();
      return state.answer;
    },
    async retain(_server, bankId, retained) {
      reached();
      state.banks.add(bankId);
      state.retained.push({ bankId, retained });
    },
    async importTemplate(_server, bankId) {
      reached();
      state.banks.add(bankId);
      state.templates.push(bankId);
    },
    async listBanks() {
      reached();
      return [...state.banks];
    },
    async consolidate(_server, bankId) {
      reached();
      state.consolidated.push(bankId);
    },
    async list() {
      reached();
      return { memories: [], total: 0 };
    },
    async invalidate() {
      reached();
      return false;
    },
    async deleteDocument() {
      reached();
    },
    async deleteBank(_server, bankId) {
      reached();
      state.banks.delete(bankId);
    },
  };
  return { state, client };
}

/**
 * Artemis with a test core, the core storage in memory, and fake outside services: Claude
 * answering from a script, Exa, Brave Search, TypeSafe and the open web answering what each test
 * says.
 */
export function createArtemisTest({ services = { anthropic: true } }: ArtemisTestOptions = {}) {
  const { database } = openArtemisDatabase({
    databasePath: IN_MEMORY_DATABASE,
    migrationsFolder: resolve(import.meta.dirname, '../../drizzle'),
  });
  const config = loadArtemisConfig({
    PUBLIC_URL,
    CORE_URL,
    WEB_ROOT: 'missing-web-build',
    ...(services.anthropic && { ANTHROPIC_API_KEY: 'sk-ant-test-key-1234' }),
    ...(services.exa && { EXA_API_KEY: 'exa-test-key-5678' }),
    ...(services.brave && { BRAVE_API_KEY: 'brave-test-key-9012' }),
    ...(services.typesafe && { TYPESAFE_API_KEY: 'typesafe-test-key-3456' }),
    ...(services.hindsight && { HINDSIGHT_URL }),
  });
  const core = createTestCore({ coreUrl: CORE_URL, appId: 'artemis' });
  const claude = createFakeClaude();
  const memory = createMemoryStorage();
  const hindsight = createFakeHindsight();

  const exa = {
    searches: [] as Record<string, unknown>[],
    fetch: (async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      if (url.endsWith('/search')) {
        exa.searches.push(body);
        return Response.json({
          requestId: 'search-1',
          results: [
            {
              id: 'https://example.org/babbage',
              title: 'Charles Babbage',
              url: 'https://example.org/babbage',
              publishedDate: '2026-01-02',
              highlights: ['Babbage designed the Analytical Engine.'],
            },
          ],
        });
      }
      return Response.json({
        requestId: 'contents-1',
        results: [
          { id: 'page', title: 'A page', url: 'https://example.org/page', text: 'Page text.' },
        ],
      });
    }) as typeof globalThis.fetch,
  };

  const brave = {
    requests: [] as URL[],
    fetch: (async (input) => {
      const url = new URL(String(input));
      brave.requests.push(url);
      if (url.pathname.endsWith('/images/search')) {
        return Response.json({
          results: [
            {
              title: 'Mont Saint-Michel',
              url: 'https://example.org/mont',
              thumbnail: { src: 'https://imgs.example.net/thumb.jpg' },
              properties: { url: 'https://example.org/mont.jpg', width: 1200, height: 800 },
            },
          ],
        });
      }
      return Response.json({
        web: { results: [{ title: 'A shop', url: 'https://shop.example.com/kettle' }] },
      });
    }) as typeof globalThis.fetch,
  };

  /** Jev: picks `level`, or fails with `status`; each request's body is kept. */
  const typesafe = {
    requests: [] as Record<string, unknown>[],
    level: 'high' as EffortLevel,
    status: 200,
    fetch: (async (_input, init) => {
      typesafe.requests.push(JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>);
      if (typesafe.status !== 200) return new Response('Unavailable', { status: typesafe.status });
      return Response.json({
        model: 'jev-latest',
        answers: { reasoning_effort: { type: 'choice', choice: typesafe.level } },
      });
    }) as typeof globalThis.fetch,
  };

  /** The open web: pages and pictures by address. */
  const pages = new Map<string, WebPage>();
  const requested: string[] = [];
  const webFetch: WebFetch = async (url) => {
    requested.push(url);
    const page = pages.get(url);
    if (!page) return webResponse(404, new Uint8Array(), {});
    const headers: Record<string, string> = { 'content-type': page.type };
    if (page.location) headers.location = page.location;
    return webResponse(page.status ?? 200, page.body, headers);
  };
  const web = { pages, requested, fetch: webFetch };

  const { app, stop } = createArtemisApp({
    database,
    config,
    fetch: core.fetch,
    storage: memory.storage,
    anthropicFetch: claude.fetch,
    exaFetch: exa.fetch,
    braveFetch: brave.fetch,
    typesafeFetch: typesafe.fetch,
    webFetch: web.fetch,
    hindsight: hindsight.client,
  });

  /** A signed-in account's session cookie; an administrator of the platform's apps or not. */
  const signedIn = (account = ADA, administrator = false) =>
    createTestAppSession({
      database,
      config: artemisPlatformConfig(config),
      account: {
        id: account.id,
        email: `${account.name.split(' ')[0]?.toLowerCase()}@example.com`,
        name: account.name,
        avatar: { kind: 'generated', seed: account.id },
      },
      permissions: ['account:read'],
      administrator,
    });

  /** A call of the web client: JSON in, from Artemis's origin. */
  const call = (method: string, path: string, cookie: string, body?: unknown) =>
    app.request(path, {
      method,
      headers: {
        cookie,
        origin: PUBLIC_URL,
        ...(body !== undefined && { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  /** The turn's events until it ends (none when it ended already). */
  const follow = async (cookie: string, conversationId: string): Promise<TurnEvent[]> => {
    const response = await call(
      'GET',
      fillPath(ARTEMIS_API_PATHS.turn, { conversationId }),
      cookie,
    );
    if (response.status === 204) return [];
    const text = await response.text();
    return text
      .split('\n\n')
      .filter((chunk) => chunk.startsWith(`event: ${TURN_EVENT_NAME}`))
      .map((chunk) => JSON.parse(chunk.slice(chunk.indexOf('data: ') + 6)) as TurnEvent);
  };

  const conversation = async (cookie: string, conversationId: string): Promise<Conversation> =>
    (
      await call('GET', fillPath(ARTEMIS_API_PATHS.conversation, { conversationId }), cookie)
    ).json() as Promise<Conversation>;

  /** Starts a turn (a new conversation without `conversationId`), and waits for its end. */
  const send = async (cookie: string, input: TurnInput, conversationId?: string) => {
    const response = await call(
      'POST',
      conversationId === undefined
        ? ARTEMIS_API_PATHS.conversations
        : fillPath(ARTEMIS_API_PATHS.turns, { conversationId }),
      cookie,
      input,
    );
    if (response.status !== 201) {
      throw new Error(`The turn did not start (${response.status}): ${await response.text()}`);
    }
    const started = (await response.json()) as TurnStarted;
    const events = await follow(cookie, started.conversationId);
    return { started, events, conversation: await conversation(cookie, started.conversationId) };
  };

  /** Uploads an attachment. */
  const upload = async (cookie: string, file: File) => {
    const form = new FormData();
    form.set('file', file);
    return app.request(ARTEMIS_API_PATHS.files, {
      method: 'POST',
      headers: { cookie, origin: PUBLIC_URL },
      body: form,
    });
  };

  return {
    app,
    stop,
    core,
    database,
    claude: claude.state,
    exa,
    brave,
    typesafe,
    web,
    hindsight: hindsight.state,
    hindsightClient: hindsight.client,
    storage: memory.files,
    signedIn,
    call,
    follow,
    conversation,
    send,
    upload,
  };
}

export type ArtemisTest = ReturnType<typeof createArtemisTest>;
