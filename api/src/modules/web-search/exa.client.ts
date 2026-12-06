import type { Logger } from '@ismou-workspace/server-kit';
import { Exa } from 'exa-js';

/** How long a search or a page read may take. */
const REQUEST_TIMEOUT_MS = 30_000;

/** The most text of one page Claude is given. */
const MAX_PAGE_CHARACTERS = 20_000;

/** A page a search found, with the passages that answer it best. */
export interface FoundPage {
  title: string | null;
  url: string;
  publishedDate: string | null;
  highlights: string[];
}

/** A page read whole. */
export interface ReadPage {
  title: string | null;
  url: string;
  text: string;
}

export interface ExaClientOptions {
  logger: Logger;
  /** Outbound HTTP to Exa (tests). Defaults to the global `fetch`. */
  fetch?: typeof globalThis.fetch;
}

/** Exa: the web Claude searches and reads. */
export function createExaClient({ logger, fetch }: ExaClientOptions) {
  const clientOf = (apiKey: string) =>
    new Exa(apiKey, {
      timeout: REQUEST_TIMEOUT_MS,
      fetch,
      warnings: (warning) => logger.warn({ warning }, 'Exa warned about a request.'),
    });

  return {
    async search(
      apiKey: string,
      query: string,
      count: number,
      signal: AbortSignal,
    ): Promise<FoundPage[]> {
      const response = await clientOf(apiKey).search(
        query,
        { numResults: count, contents: { highlights: true } },
        { signal },
      );
      return response.results.map((result) => ({
        title: result.title,
        url: result.url,
        publishedDate: result.publishedDate ?? null,
        highlights: result.highlights,
      }));
    },

    /** The page's text; `undefined` when Exa could not read it. */
    async read(apiKey: string, url: string, signal: AbortSignal): Promise<ReadPage | undefined> {
      const response = await clientOf(apiKey).getContents(
        [url],
        { text: { maxCharacters: MAX_PAGE_CHARACTERS } },
        { signal },
      );
      const [page] = response.results;
      return page && { title: page.title, url: page.url, text: page.text };
    },
  };
}

export type ExaClient = ReturnType<typeof createExaClient>;
