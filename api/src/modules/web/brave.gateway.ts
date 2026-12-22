import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

const BRAVE_API_URL = 'https://api.search.brave.com/res/v1';

const REQUEST_TIMEOUT_MS = 10_000;

/** What a `429` says when its quota, not its rate, is spent. */
const QUOTA_SPENT = /quota|credit/i;

const BraveImageResponseSchema = z.object({
  results: z.array(
    z.object({
      title: z.string().optional(),
      /** The page the picture is on. */
      url: z.string(),
      thumbnail: z.object({ src: z.string() }).partial().optional(),
      properties: z
        .object({ url: z.string(), width: z.number(), height: z.number() })
        .partial()
        .optional(),
    }),
  ),
});

const BraveWebResponseSchema = z.object({
  web: z
    .object({
      results: z.array(
        z.object({
          title: z.string().optional(),
          url: z.string(),
          description: z.string().optional(),
        }),
      ),
    })
    .optional(),
});

/** A picture Brave Search found. */
export interface FoundImage {
  title: string;
  pageUrl: string;
  /** The picture itself, when Brave knows it. */
  imageUrl: string | null;
  /** A small copy Brave serves. */
  thumbnailUrl: string | null;
  width: number | null;
  height: number | null;
}

/** A page Brave Search found. */
export interface FoundLink {
  title: string;
  url: string;
  /** What the page says about the query (empty when Brave gives nothing). */
  description: string;
}

/**
 * A key with no credits left: Brave Search answers `402`, or a `429` saying the quota is spent.
 * Visuals hands over to the next key on it; a rate limit is not this (it passes).
 */
export class BraveCreditsExhausted extends Error {
  constructor() {
    super('Brave Search has no credits left on this key.');
  }
}

export interface BraveGatewayOptions {
  /** Outbound HTTP to Brave Search (tests). Defaults to the global `fetch`. */
  fetch?: typeof globalThis.fetch;
}

/** Brave Search: web searches, and the pictures and the product pages of visuals. */
export function createBraveGateway({ fetch = globalThis.fetch }: BraveGatewayOptions = {}) {
  async function search<Schema extends z.ZodType>(
    apiKey: string,
    endpoint: string,
    params: Record<string, string>,
    schema: Schema,
  ): Promise<z.output<Schema>> {
    const url = new URL(`${BRAVE_API_URL}/${endpoint}`);
    for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
    const response = await fetch(url, {
      headers: { accept: 'application/json', 'x-subscription-token': apiKey },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (
      response.status === 402 ||
      (response.status === 429 && QUOTA_SPENT.test(await response.text()))
    ) {
      throw new BraveCreditsExhausted();
    }
    if (response.status === 401 || response.status === 403) {
      throw new HTTPException(502, {
        message: "Brave Search refused Artemis's key: an administrator checks it in the settings.",
      });
    }
    if (!response.ok) {
      throw new HTTPException(502, {
        message: `Brave Search did not answer (status ${response.status}).`,
      });
    }
    const parsed = schema.safeParse(await response.json().catch(() => undefined));
    if (!parsed.success) {
      throw new HTTPException(502, { message: 'Brave Search answered unexpectedly.' });
    }
    return parsed.data;
  }

  return {
    async images(apiKey: string, query: string, count: number): Promise<FoundImage[]> {
      const { results } = await search(
        apiKey,
        'images/search',
        { q: query, count: String(count), safesearch: 'strict' },
        BraveImageResponseSchema,
      );
      return results.map((result) => ({
        title: result.title ?? '',
        pageUrl: result.url,
        imageUrl: result.properties?.url ?? null,
        thumbnailUrl: result.thumbnail?.src ?? null,
        width: result.properties?.width ?? null,
        height: result.properties?.height ?? null,
      }));
    },

    async links(apiKey: string, query: string, count: number): Promise<FoundLink[]> {
      const { web } = await search(
        apiKey,
        'web/search',
        { q: query, count: String(count), safesearch: 'moderate' },
        BraveWebResponseSchema,
      );
      return (web?.results ?? []).map((result) => ({
        title: result.title ?? result.url,
        url: result.url,
        description: result.description ?? '',
      }));
    },
  };
}

export type BraveGateway = ReturnType<typeof createBraveGateway>;
