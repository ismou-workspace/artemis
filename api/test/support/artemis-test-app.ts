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
import type { WebFetch, WebResponse } from '../../src/modules/visuals/public-web.gateway';
import { createFakeEntityCore } from './fake-entity-core';

export const PUBLIC_URL = 'http://localhost:4600';
export const CORE_URL = 'http://localhost:4000';

export const ADA = { id: '0a7d3c52-6f1e-4b8a-9c2d-1e4f5a6b7c8d', name: 'Ada Lovelace' };
export const GRACE = { id: '5c1e9b7a-2d4f-4e6a-8b0c-9d8e7f6a5b4c', name: 'Grace Hopper' };

/** A page a text of Claude's cites, found by its web search. */
export interface ScriptedCitation {
  url: string;
  title: string;
}

/** A block of Claude's message, as the fake Claude writes it. */
export type ScriptedBlock =
  | { type: 'text'; text: string; citations?: ScriptedCitation[] }
  | { type: 'thinking'; thinking: string }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
  | { type: 'server_tool_use'; id: string; name: string; input: Record<string, unknown> }
  /** The result of one of Claude's own tools, which comes whole (`web_search_tool_result`…). */
  | { type: 'result'; block: { type: string; tool_use_id: string; content: unknown } };

/** One message the fake Claude answers with. */
export interface ScriptedMessage {
  blocks: ScriptedBlock[];
  stopReason?: 'end_turn' | 'tool_use' | 'max_tokens' | 'refusal' | 'pause_turn';
  /** What its prompt took, in tokens (fresh, read from the cache, written to it): 10 fresh by default. */
  usage?: {
    input_tokens: number;
    cache_read_input_tokens?: number;
    cache_creation_input_tokens?: number;
  };
  /** Holds the stream after its first block until this settles (a test stopping it). */
  hold?: Promise<void>;
}

/** The container the fake Claude starts when a request names none, unless a test sets another. */
export const NEW_CONTAINER = 'container_new';

/** The container a request names (alone, or with its skills); none for a new one. */
export function containerIdOf(request: Record<string, unknown> | undefined): string | undefined {
  const container = request?.container;
  if (typeof container === 'string') return container;
  const id = (container as { id?: unknown } | undefined)?.id;
  return typeof id === 'string' ? id : undefined;
}

/** The skills a request loads in its container. */
export function skillsOf(request: Record<string, unknown> | undefined): unknown[] {
  const container = request?.container as { skills?: unknown[] } | string | undefined;
  return typeof container === 'object' ? (container.skills ?? []) : [];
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

/** The server-sent events of a Claude message, as the Messages API streams them. */
function messageEvents(
  { blocks, stopReason = 'end_turn', usage = { input_tokens: 10 } }: ScriptedMessage,
  model: string,
  container: string,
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
          container: null,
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
      case 'tool_use':
      case 'server_tool_use':
        start(index, {
          type: block.type,
          id: block.id,
          name: block.name,
          input: {},
          ...(block.type === 'server_tool_use' && { caller: { type: 'direct' } }),
        });
        delta(index, { type: 'input_json_delta', partial_json: JSON.stringify(block.input) });
        break;
      case 'result':
        start(index, { caller: { type: 'direct' }, ...block.block });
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
        container: { id: container, expires_at: '2027-01-05T00:00:00Z', skills: null },
      },
      usage: { output_tokens: 20 },
    },
  ]);
  events.push(['message_stop', { type: 'message_stop' }]);
  return events;
}

/** A file of the fake Files API. */
interface ClaudeFile {
  name: string;
  type: string;
  content: Uint8Array;
  /** Made by Claude's code execution tool: only those download. */
  downloadable: boolean;
}

const fileMetadata = (id: string, file: ClaudeFile) => ({
  id,
  type: 'file',
  filename: file.name,
  mime_type: file.type,
  size_bytes: file.content.byteLength,
  created_at: '2026-12-06T00:00:00Z',
  downloadable: file.downloadable,
});

/**
 * The fake Claude: it answers each request with the next scripted message, and keeps the
 * files of its Files API.
 */
function createFakeClaude() {
  const state = {
    script: [] as ScriptedMessage[],
    /** The body of every request of an answer, in order. */
    requests: [] as Record<string, unknown>[],
    title: 'Analytical engines' as string | undefined,
    /** Whether Claude refuses Artemis's key. */
    refuses: false,
    /** Whether Claude refuses to load skills (another workspace's). */
    refusesSkills: false,
    /** The container a request naming none gets. */
    container: NEW_CONTAINER,
    /** Containers that expired: a request naming one is refused. */
    expired: new Set<string>(),
    /** The files of its Files API, by id: those Artemis gave, those Claude made. */
    files: new Map<string, ClaudeFile>(),
    /** The files Artemis deleted. */
    deleted: [] as string[],
    /** The skills of its Skills API, by id: each version's file names, in order. */
    skills: new Map<string, { id: string; files: string[] }[]>(),
    /** The skills Artemis deleted. */
    deletedSkills: [] as string[],
  };

  /** Claude's Skills API: skills uploaded (a new one, a new version), listed, deleted. */
  const skillsApi = async (url: URL, init: RequestInit | undefined): Promise<Response> => {
    const [, , , skillId, versions, versionId] = url.pathname.split('/');
    const method = init?.method ?? 'GET';
    const uploaded = async () => {
      const form = init?.body as FormData;
      return [...form.values()].flatMap((value) => (value instanceof File ? [value.name] : []));
    };
    if (!skillId && method === 'POST') {
      const id = `skill_${randomUUID()}`;
      const version = { id: `version_${randomUUID()}`, files: await uploaded() };
      state.skills.set(id, [version]);
      return Response.json({
        id,
        type: 'skill',
        display_name: 'skill',
        latest_version_id: version.id,
        source: { type: 'custom' },
        created_at: '2026-12-06T00:00:00Z',
        updated_at: '2026-12-06T00:00:00Z',
      });
    }
    const skill = skillId ? state.skills.get(skillId) : undefined;
    if (!skillId || !skill) {
      return Response.json(
        { type: 'error', error: { type: 'not_found_error', message: 'Skill not found.' } },
        { status: 404 },
      );
    }
    if (versions && method === 'POST') {
      const version = { id: `version_${randomUUID()}`, files: await uploaded() };
      skill.push(version);
      return Response.json({ id: version.id, type: 'skill_version', skill_id: skillId });
    }
    if (versions && method === 'GET') {
      return Response.json({
        data: skill.map((version) => ({ id: version.id, type: 'skill_version' })),
        next_page: null,
      });
    }
    if (versions && versionId && method === 'DELETE') {
      state.skills.set(
        skillId,
        skill.filter((version) => version.id !== versionId),
      );
      return Response.json({ id: versionId, type: 'skill_version_deleted' });
    }
    if (method === 'DELETE') {
      if (skill.length > 0) {
        return Response.json(
          {
            type: 'error',
            error: { type: 'invalid_request_error', message: 'Delete its versions first.' },
          },
          { status: 400 },
        );
      }
      state.skills.delete(skillId);
      state.deletedSkills.push(skillId);
      return Response.json({ id: skillId, type: 'skill_deleted' });
    }
    return Response.json({ id: skillId, type: 'skill' });
  };

  /** A file Claude made with its code execution tool: its id, for a scripted result. */
  const made = (name: string, type: string, text: string): string => {
    const id = `file_${randomUUID()}`;
    state.files.set(id, {
      name,
      type,
      content: new TextEncoder().encode(text),
      downloadable: true,
    });
    return id;
  };

  const filesApi = async (url: URL, init: RequestInit | undefined): Promise<Response> => {
    const [, , , id, content] = url.pathname.split('/');
    const method = init?.method ?? 'GET';
    if (!id && method === 'POST') {
      const form = init?.body as FormData;
      const file = form.get('file') as File;
      const uploaded = `file_${randomUUID()}`;
      state.files.set(uploaded, {
        name: file.name,
        type: file.type,
        content: new Uint8Array(await file.arrayBuffer()),
        downloadable: false,
      });
      return Response.json(fileMetadata(uploaded, state.files.get(uploaded) as ClaudeFile));
    }
    const file = id ? state.files.get(id) : undefined;
    if (!id || !file) {
      return Response.json(
        { type: 'error', error: { type: 'not_found_error', message: 'File not found.' } },
        { status: 404 },
      );
    }
    if (method === 'DELETE') {
      state.files.delete(id);
      state.deleted.push(id);
      return Response.json({ id, type: 'file_deleted' });
    }
    if (content)
      return new Response(Buffer.from(file.content), { headers: { 'content-type': file.type } });
    return Response.json(fileMetadata(id, file));
  };

  const fetch = (async (input, init) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    if (state.refuses) {
      return Response.json(
        { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } },
        { status: 401 },
      );
    }
    if (url.pathname.startsWith('/v1/files')) return filesApi(url, init);
    if (url.pathname.startsWith('/v1/skills')) return skillsApi(url, init);
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    const signal = init?.signal ?? undefined;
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
    if (state.refusesSkills && skillsOf(body).length > 0) {
      return Response.json(
        {
          type: 'error',
          error: { type: 'invalid_request_error', message: 'Skill not found in this workspace.' },
        },
        { status: 400 },
      );
    }
    const container = containerIdOf(body) ?? state.container;
    if (state.expired.has(container)) {
      return Response.json(
        {
          type: 'error',
          error: { type: 'invalid_request_error', message: `Container ${container} has expired.` },
        },
        { status: 400 },
      );
    }
    const message = state.script.shift() ?? { blocks: [{ type: 'text', text: 'Done.' }] };
    const encoder = new TextEncoder();
    const events = messageEvents(message, String(body.model), container);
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

  return { state, fetch, made };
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
  /** The services the environment names the keys of, set from the start. */
  services?: { anthropic?: boolean; brave?: boolean; groq?: boolean; openai?: boolean };
}

/**
 * Artemis with a test core, the core storage in memory, and fake outside services: Claude
 * answering from a script (with its Files and Skills APIs), Brave Search, Groq, OpenAI and the
 * open web answering what each test says.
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

export function createArtemisTest({ services = { anthropic: true } }: ArtemisTestOptions = {}) {
  const { database } = openArtemisDatabase({
    databasePath: IN_MEMORY_DATABASE,
    migrationsFolder: resolve(import.meta.dirname, '../../drizzle'),
  });
  const config = loadArtemisConfig({
    PUBLIC_URL,
    DATABASE_PATH: IN_MEMORY_DATABASE,
    CORE_URL,
    WEB_ROOT: 'missing-web-build',
    ...(services.anthropic && { ANTHROPIC_API_KEY: 'sk-ant-test-key-1234' }),
    ...(services.brave && { BRAVE_API_KEY: 'brave-test-key-9012' }),
    ...(services.groq && { GROQ_API_KEY: 'gsk-test-key-3456' }),
    ...(services.openai && { OPENAI_API_KEY: 'sk-openai-test-key-7890' }),
  });
  const secrets = createSecretBox(loadSecretKey({ databasePath: IN_MEMORY_DATABASE }));
  const entities = createFakeEntityCore();
  const core = createTestCore({ coreUrl: CORE_URL, appId: 'artemis', routes: entities.routes });
  const claude = createFakeClaude();
  const memory = createMemoryStorage();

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

  /** Groq: it hears `text` in every recording, and keeps what it was sent. */
  const groq = {
    text: 'Hello Artemis.',
    /** Whether Groq refuses Artemis's key. */
    refuses: false,
    requests: [] as { authorization: string | null; form: FormData }[],
    fetch: (async (_input, init) => {
      const authorization = new Headers(init?.headers).get('authorization');
      groq.requests.push({ authorization, form: init?.body as FormData });
      if (groq.refuses) {
        return Response.json({ error: { message: 'Invalid API Key' } }, { status: 401 });
      }
      return Response.json({ text: ` ${groq.text} ` });
    }) as typeof globalThis.fetch,
  };

  /**
   * OpenAI: it hears `text` in every recording, draws `picture` (PNG bytes) for every prompt,
   * and keeps what it was sent.
   */
  const openai = {
    text: 'Bonjour Artemis.',
    picture: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]),
    /** Whether OpenAI refuses Artemis's key. */
    refuses: false,
    requests: [] as { url: string; authorization: string | null; body: FormData | unknown }[],
    fetch: (async (input, init) => {
      const url = String(input);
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
      if (url.endsWith('/audio/transcriptions')) return Response.json({ text: ` ${openai.text} ` });
      return Response.json({
        data: [{ b64_json: Buffer.from(openai.picture).toString('base64') }],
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

  const { app, stop, sweepTemporary } = createArtemisApp({
    database,
    config,
    secrets,
    fetch: core.fetch,
    storage: memory.storage,
    anthropicFetch: claude.fetch,
    braveFetch: brave.fetch,
    groqFetch: groq.fetch,
    openaiFetch: openai.fetch,
    webFetch: web.fetch,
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
    sweepTemporary,
    core,
    /** The core's entities: types, providers, entities, and the calls Artemis made. */
    entities,
    database,
    claude: claude.state,
    /** Makes a file as Claude's code execution tool does: its id, for a scripted result. */
    claudeMade: claude.made,
    brave,
    groq,
    openai,
    web,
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
