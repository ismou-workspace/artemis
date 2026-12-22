import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import type { CoreStorageClient } from '@ismou-workspace/app-server';
import { createTestAppSession, createTestCore } from '@ismou-workspace/app-server/testing';
import {
  ARTEMIS_API_PATHS,
  type ArtemisUIMessageChunk,
  type Conversation,
  type TurnInput,
} from '@ismou-workspace/artemis-contracts';
import { type DelegablePermission, fillPath, type StoredFile } from '@ismou-workspace/contracts';
import { createSecretBox, IN_MEMORY_DATABASE, loadSecretKey } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import { artemisPlatformConfig, createArtemisApp } from '../../src/artemis.app';
import { loadArtemisConfig } from '../../src/artemis.config';
import { openArtemisDatabase } from '../../src/database/artemis-database';
import type { WebFetch, WebResponse } from '../../src/modules/web/public-web.gateway';
import { createFakeDormice, DORMICE_URL } from './fake-dormice';
import { createFakeEntityCore } from './fake-entity-core';

export const PUBLIC_URL = 'http://localhost:4600';
export const CORE_URL = 'http://localhost:4000';

export const ADA = { id: '0a7d3c52-6f1e-4b8a-9c2d-1e4f5a6b7c8d', name: 'Ada Lovelace' };
export const GRACE = { id: '5c1e9b7a-2d4f-4e6a-8b0c-9d8e7f6a5b4c', name: 'Grace Hopper' };

/** A page Melious cites, found by its web search. */
export interface ScriptedCitation {
  url: string;
  title: string;
}

/** A block in a scripted Melious response. */
export type ScriptedBlock =
  | { type: 'text'; text: string; citations?: ScriptedCitation[] }
  | { type: 'thinking'; thinking: string }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
  /** A tool the provider runs itself (Claude's web), and what it gave. */
  | { type: 'server_tool_use'; id: string; name: string; input: Record<string, unknown> }
  | { type: 'web_search_tool_result'; tool_use_id: string; content: unknown };

/** One message Melious answers with. */
export interface ScriptedMessage {
  blocks: ScriptedBlock[];
  stopReason?: 'end_turn' | 'tool_use' | 'max_tokens' | 'refusal';
  /** What its prompt took in tokens (10 input tokens by default). */
  usage?: {
    input_tokens: number;
    cache_read_input_tokens?: number;
    cache_creation_input_tokens?: number;
  };
  /** Holds the stream after its first block until this settles (a test stopping it). */
  hold?: Promise<void>;
}

function citationOf({ url, title }: ScriptedCitation) {
  return {
    type: 'web_search_result_location',
    url,
    title,
    cited_text: `About ${title}.`,
    encrypted_index: `index-${url}`,
  };
}

/** A Melious Messages API-compatible event stream. */
function messageEvents(
  { blocks, stopReason = 'end_turn', usage = { input_tokens: 10 } }: ScriptedMessage,
  model: string,
) {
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
          usage: { ...usage, output_tokens: 0 },
        },
      },
    ],
  ];
  const start = (index: number, block: unknown) =>
    events.push([
      'content_block_start',
      { type: 'content_block_start', index, content_block: block },
    ]);
  const delta = (index: number, value: unknown) =>
    events.push(['content_block_delta', { type: 'content_block_delta', index, delta: value }]);
  blocks.forEach((block, index) => {
    switch (block.type) {
      case 'text':
        start(index, { type: 'text', text: '', citations: null });
        delta(index, { type: 'text_delta', text: block.text });
        for (const citation of block.citations ?? []) {
          delta(index, { type: 'citations_delta', citation: citationOf(citation) });
        }
        break;
      case 'thinking':
        start(index, { type: 'thinking', thinking: '', signature: '' });
        delta(index, { type: 'thinking_delta', thinking: block.thinking });
        delta(index, { type: 'signature_delta', signature: `signature-${index}` });
        break;
      case 'web_search_tool_result':
        start(index, block);
        break;
      case 'server_tool_use':
      case 'tool_use':
        start(index, {
          type: block.type,
          id: block.id,
          name: block.name,
          input: {},
        });
        delta(index, { type: 'input_json_delta', partial_json: JSON.stringify(block.input) });
        break;
    }
    events.push(['content_block_stop', { type: 'content_block_stop', index }]);
  });
  events.push([
    'message_delta',
    {
      type: 'message_delta',
      delta: {
        stop_reason: stopReason,
        stop_sequence: null,
      },
      usage: { output_tokens: 20 },
    },
  ]);
  events.push(['message_stop', { type: 'message_stop' }]);
  return events;
}

/**
 * The fake Melious API: it answers each request with the next scripted message and hosted tool
 * result.
 */
function createFakeMelious() {
  const state = {
    script: [] as ScriptedMessage[],
    /** The body of every request of an answer, in order. */
    requests: [] as Record<string, unknown>[],
    title: 'Analytical engines' as string | undefined,
    /**
     * Holds the requests that are not streamed (naming, compaction) until it settles, or until
     * their signal aborts: a slow answer of those.
     */
    plainHold: undefined as Promise<void> | undefined,
    /** Whether Melious refuses Artemis's key on a Messages request. */
    refuses: false,
    transcription: 'Hello Artemis.',
    refusesTranscription: false,
    transcriptions: [] as { authorization: string | null; form: FormData }[],
    toolError: null as string | null,
    toolResult: undefined as unknown,
    toolExecutions: [] as { slug: string; parameters: Record<string, unknown> }[],
  };

  const fetch = (async (input, init) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    if (url.pathname === '/v1/models' && url.hostname === 'api.anthropic.com') {
      return Response.json({ data: [{ id: 'claude-opus-5-5', type: 'model' }] });
    }
    if (url.pathname === '/v1/models') {
      // With `include_meta`, Melious gives each model's prices, in euros per million tokens.
      return Response.json({
        data: [
          {
            id: 'glm-5.3-flash',
            _meta: {
              pricing: {
                input_cost_per_million_eur: 0.5,
                output_cost_per_million_eur: 1.5,
                cache_read_cost_per_million_eur: 0.13,
                currency: 'EUR',
              },
            },
          },
        ],
      });
    }
    if (url.pathname === '/v1/tools/openai') {
      return Response.json({
        data: [
          {
            slug: 'web-search',
            type: 'function',
            function: {
              name: 'web_search',
              description: 'Search the web.',
              parameters: { type: 'object', properties: { query: { type: 'string' } } },
            },
          },
          {
            slug: 'scrape-url',
            type: 'function',
            function: {
              name: 'scrape_url',
              description: 'Read a web page.',
              parameters: { type: 'object', properties: { url: { type: 'string' } } },
            },
          },
          {
            slug: 'code-execution',
            type: 'function',
            function: {
              name: 'code_execution',
              description: 'Run code.',
              parameters: { type: 'object', properties: { code: { type: 'string' } } },
            },
          },
        ],
      });
    }
    if (url.pathname.startsWith('/v1/tools/') && url.pathname.endsWith('/execute')) {
      const { parameters } = JSON.parse(String(init?.body)) as {
        parameters: Record<string, unknown>;
      };
      const slug = url.pathname.split('/')[3] ?? '';
      state.toolExecutions.push({ slug, parameters });
      return Response.json({
        success: state.toolError === null,
        result:
          state.toolResult ??
          (slug === 'code-execution'
            ? { stdout: 'Written.', stderr: '', return_code: 0 }
            : [{ title: 'Charles Babbage', url: 'https://example.org/babbage' }]),
        error: state.toolError,
      });
    }
    if (url.pathname === '/v1/audio/transcriptions') {
      if (state.refusesTranscription) {
        return Response.json({ error: { message: 'invalid API key' } }, { status: 401 });
      }
      const form = init?.body as FormData;
      state.transcriptions.push({
        authorization: new Headers(init?.headers).get('authorization'),
        form,
      });
      return Response.json({ text: ` ${state.transcription} ` });
    }
    if (state.refuses) {
      return Response.json(
        { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } },
        { status: 401 },
      );
    }
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    const signal = init?.signal ?? undefined;
    if (!body.stream) {
      // A request that is not streamed: naming the conversation, or summarizing a span.
      if (state.plainHold) {
        await Promise.race([
          state.plainHold,
          new Promise<never>((_, reject) => {
            signal?.addEventListener(
              'abort',
              () => reject(new DOMException('Aborted', 'AbortError')),
              {
                once: true,
              },
            );
          }),
        ]);
      }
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
    // The AI SDK sends the system prompt as blocks: requests keep it as the text it is.
    if (Array.isArray(body.system)) {
      body.system = (body.system as { text: string }[]).map((block) => block.text).join('\n');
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

/** What Mistral is sent (its chat completions). */
interface MistralBody {
  model: string;
  stream?: boolean;
  messages: unknown[];
}

export interface ArtemisTestOptions {
  /** What TypeSafe AI's decision model answers. */
  typesafe?: { choice?: string; status?: number };
  /** The services the environment names the keys of, set from the start. */
  services?: {
    melious?: boolean;
    mistral?: boolean;
    brave?: boolean;
    openai?: boolean;
    anthropic?: boolean;
    exa?: boolean;
    dormice?: boolean;
  };
}

/**
 * Artemis with a test core, the core storage in memory, and fake outside services: Melious,
 * Brave Search, OpenAI and the open web answering what each test says.
 */
/**
 * The UI message chunks of an answer's stream, `[DONE]` and heartbeats left out: all of them, or
 * up to the first that `until` matches, the stream then left.
 */
export async function readChunks(
  response: Response,
  until?: (chunk: ArtemisUIMessageChunk) => boolean,
): Promise<ArtemisUIMessageChunk[]> {
  const reader = response.body?.getReader();
  if (!reader) return [];
  const decoder = new TextDecoder();
  const chunks: ArtemisUIMessageChunk[] = [];
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return chunks;
    text += decoder.decode(value, { stream: true });
    const frames = text.split('\n\n');
    text = frames.pop() ?? '';
    for (const frame of frames) {
      if (!frame.startsWith('data: ') || frame === 'data: [DONE]') continue;
      const chunk = JSON.parse(frame.slice('data: '.length)) as ArtemisUIMessageChunk;
      chunks.push(chunk);
      if (until?.(chunk)) {
        await reader.cancel();
        return chunks;
      }
    }
  }
}

export function createArtemisTest({
  services = { melious: true },
  typesafe: decision = {},
}: ArtemisTestOptions = {}) {
  const { database } = openArtemisDatabase({
    databasePath: IN_MEMORY_DATABASE,
    migrationsFolder: resolve(import.meta.dirname, '../../drizzle'),
  });
  const config = loadArtemisConfig({
    PUBLIC_URL,
    DATABASE_PATH: IN_MEMORY_DATABASE,
    CORE_URL,
    WEB_ROOT: 'missing-web-build',
    ...(services.melious && { MELIOUS_API_KEY: 'melious-test-key-1234' }),
    ...(services.mistral && { MISTRAL_API_KEY: 'mistral-test-key-5678' }),
    ...(services.brave && { BRAVE_API_KEY: 'brave-test-key-9012' }),
    ...(services.openai && { OPENAI_API_KEY: 'sk-openai-test-key-7890' }),
    ...(services.anthropic && { ANTHROPIC_API_KEY: 'sk-ant-test-key-3456' }),
    ...(services.exa && { EXA_API_KEY: 'exa-test-key-2468' }),
    ...(services.dormice && {
      DORMICE_ENDPOINT: DORMICE_URL,
      DORMICE_API_TOKEN: 'dormice-test-token',
    }),
  });
  const secrets = createSecretBox(loadSecretKey({ databasePath: IN_MEMORY_DATABASE }));
  const entities = createFakeEntityCore();
  const core = createTestCore({ coreUrl: CORE_URL, appId: 'artemis', routes: entities.routes });
  const melious = createFakeMelious();
  const memory = createMemoryStorage();
  const dormice = createFakeDormice();
  /** Exa: one page found, and its text. */
  const exa = {
    requests: [] as { path: string; body: Record<string, unknown> }[],
    fetch: (async (input, init) => {
      const path = new URL(String(input)).pathname;
      exa.requests.push({ path, body: JSON.parse(String(init?.body)) });
      const page = { title: 'Ada', url: 'https://example.org/ada' };
      return Response.json({
        results: [
          path === '/search'
            ? { ...page, highlights: ['A pioneer.'] }
            : { ...page, text: 'Her life.' },
        ],
      });
    }) as typeof globalThis.fetch,
  };

  const brave = {
    requests: [] as URL[],
    /** The key each request was sent with, in order. */
    keys: [] as string[],
    /** Keys with no credits left: Brave answers `402` to them. */
    spent: new Set<string>(),
    fetch: (async (input, init) => {
      const url = new URL(String(input));
      brave.requests.push(url);
      const key = new Headers(init?.headers).get('x-subscription-token') ?? '';
      brave.keys.push(key);
      if (brave.spent.has(key)) {
        return new Response(JSON.stringify({ error: { code: 'QUOTA_LIMITED' } }), { status: 402 });
      }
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

  /** OpenAI: it draws `picture` (PNG bytes) for every prompt, and keeps what it was sent. */
  const openai = {
    picture: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]),
    /** Whether OpenAI refuses Artemis's key. */
    refuses: false,
    requests: [] as { url: string; authorization: string | null; body: FormData | unknown }[],
    fetch: (async (input, init) => {
      const url = String(input);
      // The model list (`OpenAiProvider`): not a request for a picture.
      if (url.endsWith('/v1/models')) return Response.json({ data: [{ id: 'gpt-5.6-luna' }] });
      const authorization = new Headers(init?.headers).get('authorization');
      const body =
        init?.body instanceof FormData ? init.body : JSON.parse(String(init?.body ?? 'null'));
      openai.requests.push({ url, authorization, body });
      if (openai.refuses) {
        return Response.json(
          { error: { message: 'Incorrect API key provided.' } },
          { status: 401 },
        );
      }
      if (url.endsWith('/v1/realtime/client_secrets')) {
        return Response.json({ value: 'ek_test', expires_at: 1_900_000_000 });
      }
      return Response.json({
        data: [{ b64_json: Buffer.from(openai.picture).toString('base64') }],
      });
    }) as typeof globalThis.fetch,
  };

  /** Mistral: it answers every request with `reply`, and keeps what it was sent. */
  /** TypeSafe AI: the decision asked for, then its choice. */
  const typesafe = {
    requests: [] as unknown[],
    fetch: (async (_input, init) => {
      typesafe.requests.push(JSON.parse(String(init?.body)));
      const { choice = 'low', status = 200 } = decision;
      return Response.json({ answers: { reasoning: { type: 'choice', choice } } }, { status });
    }) as typeof globalThis.fetch,
  };
  const mistral = {
    reply: 'Bonjour.',
    requests: [] as { url: string; authorization: string | null; body: MistralBody }[],
    fetch: (async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.endsWith('/v1/models')) {
        return Response.json({ data: [{ id: 'mistral-5-flash' }, { id: 'mistral-5-nano' }] });
      }
      const authorization = new Headers(init?.headers).get('authorization');
      const body = JSON.parse(String(init?.body ?? 'null')) as MistralBody;
      mistral.requests.push({ url, authorization, body });
      const usage = { prompt_tokens: 12, completion_tokens: 3, total_tokens: 15 };
      const base = { id: 'cmpl-1', object: 'chat.completion.chunk', model: body.model };
      if (!body.stream) {
        return Response.json({
          ...base,
          object: 'chat.completion',
          created: 1,
          choices: [
            {
              index: 0,
              message: { role: 'assistant', content: mistral.reply },
              finish_reason: 'stop',
            },
          ],
          usage,
        });
      }
      const frames = [
        {
          ...base,
          choices: [
            { index: 0, delta: { role: 'assistant', content: mistral.reply }, finish_reason: null },
          ],
        },
        { ...base, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], usage },
      ];
      return new Response(
        `${frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join('')}data: [DONE]\n\n`,
        { headers: { 'content-type': 'text/event-stream' } },
      );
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
    secrets,
    fetch: core.fetch,
    storage: memory.storage,
    meliousFetch: melious.fetch,
    mistralFetch: mistral.fetch,
    braveFetch: brave.fetch,
    openaiFetch: openai.fetch,
    webFetch: web.fetch,
    anthropicFetch: melious.fetch,
    exaFetch: exa.fetch,
    typesafeFetch: typesafe.fetch,
    dormiceFetch: dormice.fetch,
  });

  /**
   * A signed-in account's session cookie; an administrator of the platform's apps or not, and
   * the type permissions it granted Artemis besides the account.
   */
  const signedIn = (
    account = ADA,
    administrator = false,
    granted: readonly DelegablePermission[] = [],
  ) =>
    createTestAppSession({
      database,
      config: artemisPlatformConfig(config),
      account: {
        id: account.id,
        email: `${account.name.split(' ')[0]?.toLowerCase()}@example.com`,
        name: account.name,
        avatar: { kind: 'generated', seed: account.id },
      },
      permissions: ['account:read', ...granted],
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

  /** The turn's chunks until it ends (none when no answer is being written). */
  const follow = async (
    cookie: string,
    conversationId: string,
  ): Promise<ArtemisUIMessageChunk[]> => {
    const response = await call(
      'GET',
      fillPath(ARTEMIS_API_PATHS.turn, { conversationId }),
      cookie,
    );
    if (response.status === 204) return [];
    return readChunks(response);
  };

  const conversation = async (cookie: string, conversationId: string): Promise<Conversation> =>
    (
      await call('GET', fillPath(ARTEMIS_API_PATHS.conversation, { conversationId }), cookie)
    ).json() as Promise<Conversation>;

  /** Posts a turn: a new conversation, under an id of its own, without `conversationId`. */
  const post = async (cookie: string, input: unknown, conversationId: string = randomUUID()) => {
    const path = fillPath(ARTEMIS_API_PATHS.turns, { conversationId });
    return { conversationId, response: await call('POST', path, cookie, input) };
  };

  /** Starts a turn and goes, its answer written on: the answer's id. */
  const start = async (cookie: string, input: unknown, conversationId?: string) => {
    const posted = await post(cookie, input, conversationId);
    if (posted.response.status !== 200) {
      throw new Error(
        `The turn did not start (${posted.response.status}): ${await posted.response.text()}`,
      );
    }
    const [first] = await readChunks(posted.response, ({ type }) => type === 'start');
    if (first?.type !== 'start' || !first.messageId) throw new Error('The answer has no id.');
    return { conversationId: posted.conversationId, messageId: first.messageId };
  };

  /** Starts a turn (a new conversation without `conversationId`), and waits for its end. */
  const send = async (cookie: string, input: TurnInput, conversationId?: string) => {
    const posted = await post(cookie, input, conversationId);
    if (posted.response.status !== 200) {
      throw new Error(
        `The turn did not start (${posted.response.status}): ${await posted.response.text()}`,
      );
    }
    const chunks = await readChunks(posted.response);
    const first = chunks[0];
    if (first?.type !== 'start' || !first.messageId) throw new Error('The answer has no id.');
    const started = { conversationId: posted.conversationId, messageId: first.messageId };
    return { started, chunks, conversation: await conversation(cookie, started.conversationId) };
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
    /** The core's entities: types, providers, entities, and the calls Artemis made. */
    entities,
    database,
    melious: melious.state,
    mistral,
    brave,
    openai,
    web,
    exa,
    typesafe,
    dormice: dormice.state,
    storage: memory.files,
    signedIn,
    call,
    post,
    start,
    follow,
    conversation,
    send,
    upload,
  };
}

export type ArtemisTest = ReturnType<typeof createArtemisTest>;
