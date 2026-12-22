import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

const EXA_API_URL = 'https://api.exa.ai';

const REQUEST_TIMEOUT_MS = 30_000;

const SearchResponseSchema = z.object({
  results: z.array(
    z.object({
      title: z.string().nullish(),
      url: z.string(),
      publishedDate: z.string().nullish(),
      highlights: z.array(z.string()).nullish(),
    }),
  ),
});

const ContentsResponseSchema = z.object({
  results: z.array(
    z.object({ title: z.string().nullish(), url: z.string(), text: z.string().nullish() }),
  ),
});

export interface ExaGatewayOptions {
  /** Outbound HTTP to Exa (tests). Defaults to the global `fetch`. */
  fetch?: typeof globalThis.fetch;
}

/** Exa (https://exa.ai): web search, and the text of a page. */
export function createExaGateway({ fetch = globalThis.fetch }: ExaGatewayOptions = {}) {
  async function post<Schema extends z.ZodType>(
    apiKey: string,
    endpoint: string,
    body: Record<string, unknown>,
    schema: Schema,
    signal: AbortSignal,
  ): Promise<z.output<Schema>> {
    const response = await fetch(`${EXA_API_URL}/${endpoint}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': apiKey },
      body: JSON.stringify(body),
      signal: AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]),
    });
    if (response.status === 401 || response.status === 403) {
      throw new HTTPException(502, {
        message: "Exa refused Artemis's key: an administrator checks it in the settings.",
      });
    }
    if (response.status === 402) {
      throw new HTTPException(502, { message: 'Exa has no credits left.' });
    }
    if (!response.ok) {
      throw new HTTPException(502, { message: `Exa did not answer (status ${response.status}).` });
    }
    const parsed = schema.safeParse(await response.json().catch(() => undefined));
    if (!parsed.success) throw new HTTPException(502, { message: 'Exa answered unexpectedly.' });
    return parsed.data;
  }

  return {
    async search(apiKey: string, query: string, count: number, signal: AbortSignal) {
      const { results } = await post(
        apiKey,
        'search',
        { query, numResults: count, contents: { highlights: true } },
        SearchResponseSchema,
        signal,
      );
      return results.map((result) => ({
        title: result.title ?? result.url,
        url: result.url,
        excerpt: [result.publishedDate?.slice(0, 10), ...(result.highlights ?? [])]
          .filter(Boolean)
          .join('\n'),
      }));
    },

    /** The text of a page, at most `maxCharacters` of it. */
    async read(apiKey: string, url: string, maxCharacters: number, signal: AbortSignal) {
      const { results } = await post(
        apiKey,
        'contents',
        { urls: [url], text: { maxCharacters } },
        ContentsResponseSchema,
        signal,
      );
      const [page] = results;
      if (!page?.text) throw new HTTPException(502, { message: 'Exa could not read this page.' });
      return { title: page.title ?? page.url, url: page.url, text: page.text };
    },
  };
}

export type ExaGateway = ReturnType<typeof createExaGateway>;
