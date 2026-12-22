import { TOOL_NAMES } from '@ismou-workspace/artemis-contracts';
import { HTTPException } from 'hono/http-exception';
import { parse } from 'node-html-parser';
import type { ChatTool } from '../chat/chat-tools';
import { webTools } from '../chat/web-tools';
import type { MeliousGateway, MeliousToolDefinition } from '../melious/melious.gateway';
import type { ModelCatalog } from '../models/model-catalog';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import type { BraveGateway } from './brave.gateway';
import type { BraveKeys } from './brave-keys';
import type { ExaGateway } from './exa.gateway';
import type { PublicWebGateway } from './public-web.gateway';

/** The largest page Artemis reads. */
const MAX_PAGE_BYTES = 3 * 1024 * 1024;

/** The most of a page's text given to the model. */
export const MAX_PAGE_CHARACTERS = 40_000;

/** What Melious's hosted web tools are called here. */
const MELIOUS_WEB_TOOLS: Readonly<Record<string, string>> = {
  'web-search': TOOL_NAMES.webSearch,
  'scrape-url': TOOL_NAMES.webFetch,
};

/** A page a search found, with what it says about the query. */
export interface SearchResult {
  title: string;
  url: string;
  excerpt: string;
}

/** How long Melious's list of its hosted tools is kept. */
const MELIOUS_TOOLS_TTL_MS = 60 * 60 * 1000;

export interface WebServiceOptions {
  settings: Pick<ServiceSettingsService, 'providerFor' | 'find'>;
  models: Pick<ModelCatalog, 'providerIdOf' | 'webToolsOf'>;
  melious: Pick<MeliousGateway, 'tools'>;
  brave: BraveGateway;
  braveKeys: BraveKeys;
  exa: ExaGateway;
  web: PublicWebGateway;
}

/** The text of a page: what reads as its content, its menus and scripts left out. */
function textOfPage(html: string): { title: string; text: string } {
  const root = parse(html);
  const title = root.querySelector('title')?.text.trim() ?? '';
  for (const element of root.querySelectorAll('script,style,noscript,svg,nav,footer,iframe')) {
    element.remove();
  }
  const content = root.querySelector('main') ?? root.querySelector('body') ?? root;
  return { title, text: content.structuredText.replace(/\n\s*\n+/g, '\n\n').trim() };
}

/**
 * The web as models reach it. An administrator chooses who searches: the model's own provider
 * (Claude's web tools, Melious's hosted ones) when it has that, or Brave Search or Exa, whose
 * tools Artemis runs for any model. A model without a search of its own gets one of those two.
 */
export function createWebService({
  settings,
  models,
  melious,
  brave,
  braveKeys,
  exa,
  web,
}: WebServiceOptions) {
  /** Who searches for the tools Artemis runs: the one chosen, else any with a key. */
  function searcher(): 'brave' | 'exa' | undefined {
    const chosen = settings.providerFor('webSearch');
    if (chosen === 'brave' || chosen === 'exa') return chosen;
    if (settings.find('brave')) return 'brave';
    return settings.find('exa') ? 'exa' : undefined;
  }

  function exaKey(): string {
    const credentials = settings.find('exa');
    if (!credentials) throw new HTTPException(503, { message: 'Artemis has no Exa key yet.' });
    return credentials.key;
  }

  function noSearcher(): never {
    throw new HTTPException(503, {
      message: 'No web search is set up any more: an administrator removed it from the settings.',
    });
  }

  /** Melious's list of its hosted tools, as last read: every answer asks for it. */
  let listed: { key: string; at: number; tools: readonly MeliousToolDefinition[] } | undefined;

  /** Read again after a while; the list last read stands when Melious doesn't answer. */
  async function hostedTools(key: string): Promise<readonly MeliousToolDefinition[]> {
    const known = listed?.key === key ? listed : undefined;
    if (known && Date.now() - known.at < MELIOUS_TOOLS_TTL_MS) return known.tools;
    try {
      listed = { key, at: Date.now(), tools: await melious.tools(key) };
      return listed.tools;
    } catch (error) {
      if (!known) throw error;
      return known.tools;
    }
  }

  /** Melious's hosted web tools; none without its key. */
  async function meliousTools(): Promise<ChatTool[]> {
    const credentials = settings.find('melious');
    if (!credentials) return [];
    const hosted = await hostedTools(credentials.key);
    return hosted.flatMap((tool): ChatTool[] => {
      const name = MELIOUS_WEB_TOOLS[tool.slug];
      return name
        ? [
            {
              name,
              description: tool.description,
              input_schema: { ...tool.parameters, type: 'object' },
              meliousSlug: tool.slug,
            },
          ]
        : [];
    });
  }

  return {
    /** The web tools an answer by `model` is given. */
    async toolsFor(model: string | null): Promise<ChatTool[]> {
      const chosen = settings.providerFor('webSearch');
      if (chosen === undefined) return [];
      if (chosen === 'builtin') {
        const own = models.webToolsOf(model);
        if (own) return own;
        if (models.providerIdOf(model) === 'melious') return meliousTools();
      }
      return searcher() ? webTools() : [];
    },

    async search(query: string, count: number, signal: AbortSignal): Promise<SearchResult[]> {
      const chosen = searcher() ?? noSearcher();
      if (chosen === 'exa') return exa.search(exaKey(), query, count, signal);
      const found = await braveKeys.run((key) => brave.links(key, query, count));
      return found.map(({ title, url, description }) => ({ title, url, excerpt: description }));
    },

    /** The text of a page: as Exa reads it, or as Artemis fetches it (public addresses only). */
    async read(url: string, signal: AbortSignal) {
      const chosen = searcher() ?? noSearcher();
      if (chosen === 'exa') return exa.read(exaKey(), url, MAX_PAGE_CHARACTERS, signal);
      const page = await web.get(url, {
        accept: 'text/html,text/plain,application/json;q=0.9,*/*;q=0.5',
        maxBytes: MAX_PAGE_BYTES,
      });
      if (!/^text\/|json|xml/.test(page.contentType)) {
        throw new HTTPException(415, {
          message: `Not a text page (${page.contentType || 'unknown type'}).`,
        });
      }
      const body = new TextDecoder().decode(page.body);
      const read = page.contentType.includes('html') ? textOfPage(body) : { title: '', text: body };
      return {
        title: read.title || page.url,
        url: page.url,
        text: read.text.slice(0, MAX_PAGE_CHARACTERS),
      };
    },
  };
}

export type WebService = ReturnType<typeof createWebService>;
