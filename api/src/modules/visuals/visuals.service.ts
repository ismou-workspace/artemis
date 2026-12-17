import {
  type ImageResult,
  ImageResultSchema,
  type ProductLookup,
  ProductLookupSchema,
} from '@ismou-workspace/artemis-contracts';
import type { Logger } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import { parse } from 'node-html-parser';
import { z } from 'zod';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import { BraveCreditsExhausted, type BraveGateway } from './brave.gateway';
import { PublicWebError, type PublicWebGateway, publicUrl } from './public-web.gateway';
import type { WebLookupRepository } from './web-lookup.repository';
import type { WebPictureRepository } from './web-picture.repository';

/** How long an image search is kept. */
const IMAGE_SEARCH_TTL_MS = 24 * 60 * 60 * 1000;

/** How long a product lookup is kept. */
const PRODUCT_LOOKUP_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** The largest picture Artemis serves. */
const MAX_PICTURE_BYTES = 10 * 1024 * 1024;

/** The most of a product page read to find its picture. */
const MAX_PAGE_BYTES = 2 * 1024 * 1024;

/** The pictures Artemis serves: what browsers draw safely. Anything else (SVG…) is refused. */
const PICTURE_TYPES: readonly string[] = [
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/avif',
];

/** A site's icon is small: a larger file isn't one. */
const MAX_FAVICON_BYTES = 256 * 1024;

/** DuckDuckGo's icon for a site, by its name: the fallback for a site that refuses its own icon. */
const DUCKDUCKGO_ICONS = 'https://icons.duckduckgo.com/ip3';

/** The icons Artemis serves: pictures, and the `.ico` format sites' icons come in. */
const FAVICON_TYPES: readonly string[] = [
  ...PICTURE_TYPES,
  'image/x-icon',
  'image/vnd.microsoft.icon',
];

/** A host name, as an address writes it: letters, digits, dots and dashes. */
const HOST_NAME =
  /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

/** A picture of the web, as Artemis serves it. */
export interface Picture {
  contentType: string;
  body: Uint8Array;
}

export interface VisualsServiceOptions {
  brave: BraveGateway;
  web: PublicWebGateway;
  pictures: WebPictureRepository;
  lookups: WebLookupRepository;
  settings: Pick<ServiceSettingsService, 'find' | 'get' | 'keysOf'>;
  logger: Logger;
}

/**
 * What answers' visuals show of the web: pictures found for a query, and a product's page and
 * picture. Every picture is served by Artemis, fetched from the public internet only.
 */
export function createVisualsService({
  brave,
  web,
  pictures,
  lookups,
  settings,
  logger,
}: VisualsServiceOptions) {
  /** The Brave Search key Artemis uses now: the one after a key with no credits left. */
  let braveKey = 0;

  /**
   * Runs a Brave Search call with the keys in turn. A key with no credits left hands over to the
   * next one, and the last hands back to the first; the credit error comes only when every key is
   * spent. Other errors are the call's own.
   */
  async function withBraveKey<Result>(run: (key: string) => Promise<Result>): Promise<Result> {
    const keys = settings.keysOf('brave');
    if (keys.length === 0) {
      throw new HTTPException(503, { message: 'Artemis has no Brave Search key yet.' });
    }
    for (let attempt = 0; attempt < keys.length; attempt++) {
      const index = braveKey % keys.length;
      try {
        return await run(keys[index] ?? '');
      } catch (error) {
        if (!(error instanceof BraveCreditsExhausted)) throw error;
        logger.warn({ index }, 'A Brave Search key has no credits left: the next key is used.');
        braveKey = (index + 1) % keys.length;
      }
    }
    throw new HTTPException(502, {
      message: 'Brave Search has no credits left on any of the keys Artemis has.',
    });
  }

  /** What was found for `key` within `ttlMs`, or found now and kept. */
  async function cached<Schema extends z.ZodType>(
    key: string,
    ttlMs: number,
    schema: Schema,
    find: () => Promise<z.output<Schema>>,
  ): Promise<z.output<Schema>> {
    const kept = schema.safeParse(lookups.find(key, new Date(Date.now() - ttlMs)));
    if (kept.success) return kept.data;
    const found = await find();
    lookups.replace(key, found);
    return found;
  }

  /** The picture a page shows of itself (`og:image`), if it names one. */
  async function pagePicture(pageUrl: string): Promise<string | undefined> {
    try {
      const page = await web.get(pageUrl, { accept: 'text/html', maxBytes: MAX_PAGE_BYTES });
      if (!page.contentType.includes('html')) return undefined;
      const root = parse(new TextDecoder().decode(page.body));
      const named = ['meta[property="og:image"]', 'meta[name="twitter:image"]']
        .map((selector) => root.querySelector(selector)?.getAttribute('content'))
        .find(Boolean);
      return named ? publicUrl(new URL(named, page.url).href).href : undefined;
    } catch (error) {
      logger.debug({ err: error }, 'A product page could not be read.');
      return undefined;
    }
  }

  /** An icon at `url` as Artemis serves it, or none when it is not one (or cannot be read). */
  async function iconAt(url: string, host: string): Promise<Picture | undefined> {
    try {
      const found = await web.get(url, { accept: 'image/*', maxBytes: MAX_FAVICON_BYTES });
      const contentType = found.contentType.split(';')[0]?.trim().toLowerCase() ?? '';
      if (!FAVICON_TYPES.includes(contentType)) {
        throw new PublicWebError(`Not an icon Artemis serves (${contentType || 'no type'}).`);
      }
      return { contentType, body: found.body };
    } catch (error) {
      logger.debug({ err: error, host }, 'A site icon could not be read.');
      return undefined;
    }
  }

  return {
    async images(query: string, count: number): Promise<ImageResult[]> {
      return cached(
        `images:${count}:${query.toLowerCase()}`,
        IMAGE_SEARCH_TTL_MS,
        z.array(ImageResultSchema),
        async () => {
          const found = await withBraveKey((key) => brave.images(key, query, count));
          return found.flatMap((image) => {
            const thumbnail = image.thumbnailUrl ?? image.imageUrl;
            const full = image.imageUrl ?? image.thumbnailUrl;
            if (!thumbnail || !full) return [];
            return [
              {
                title: image.title,
                pageUrl: image.pageUrl,
                pictureId: pictures.replace(full),
                thumbnailId: pictures.replace(thumbnail),
                width: image.width && image.width > 0 ? Math.round(image.width) : null,
                height: image.height && image.height > 0 ? Math.round(image.height) : null,
              },
            ];
          });
        },
      );
    },

    /**
     * A product's page (the one given, or the first Brave Search finds for its name) and its
     * picture: the one its page names, or the first Brave Search finds.
     */
    async product(name: string, link: string | undefined): Promise<ProductLookup> {
      const hasKey = settings.keysOf('brave').length > 0;
      if (!link && !hasKey) {
        throw new HTTPException(503, { message: 'Artemis has no Brave Search key yet.' });
      }
      return cached(
        `product:${name.toLowerCase()}\n${link ?? ''}`,
        PRODUCT_LOOKUP_TTL_MS,
        ProductLookupSchema,
        async () => {
          const pageUrl =
            link ??
            (hasKey ? (await withBraveKey((key) => brave.links(key, name, 3)))[0]?.url : undefined);
          let picture = pageUrl ? await pagePicture(pageUrl) : undefined;
          if (!picture && hasKey) {
            const [image] = await withBraveKey((key) => brave.images(key, name, 1));
            picture = image?.imageUrl ?? image?.thumbnailUrl ?? undefined;
          }
          return {
            link: pageUrl ?? null,
            pictureId: picture ? pictures.replace(picture) : null,
          };
        },
      );
    },

    /** The picture, fetched from where it is on the web. */
    async picture(pictureId: string): Promise<Picture> {
      const url = pictures.findUrl(pictureId);
      if (!url) throw new HTTPException(404, { message: 'Picture not found.' });
      try {
        const found = await web.get(url, { accept: 'image/*', maxBytes: MAX_PICTURE_BYTES });
        const contentType = found.contentType.split(';')[0]?.trim().toLowerCase() ?? '';
        if (!PICTURE_TYPES.includes(contentType)) {
          throw new PublicWebError(`Not a picture Artemis serves (${contentType || 'no type'}).`);
        }
        return { contentType, body: found.body };
      } catch (error) {
        logger.debug({ err: error, pictureId }, 'A picture of the web could not be served.');
        throw new HTTPException(502, { message: 'The picture could not be fetched.' });
      }
    },

    /**
     * A site's icon: its `/favicon.ico`, read by Artemis (public sites only, small pictures only).
     * A site that refuses it (or has none) gets DuckDuckGo's icon for its name instead: that is the
     * one place a site's name is sent to a third party, so it is asked only for those sites.
     */
    async favicon(host: string): Promise<Picture> {
      const name = host.toLowerCase();
      if (!HOST_NAME.test(name)) throw new HTTPException(400, { message: 'Not a host name.' });
      const icon =
        (await iconAt(`https://${name}/favicon.ico`, name)) ??
        (await iconAt(`${DUCKDUCKGO_ICONS}/${name}.ico`, name));
      if (!icon) throw new HTTPException(404, { message: 'The site has no icon Artemis serves.' });
      return icon;
    },

    /** Forgets searches and lookups past their time. */
    sweep(now = Date.now()): void {
      lookups.deleteExpired(new Date(now - Math.max(IMAGE_SEARCH_TTL_MS, PRODUCT_LOOKUP_TTL_MS)));
    },
  };
}

export type VisualsService = ReturnType<typeof createVisualsService>;
