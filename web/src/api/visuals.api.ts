import {
  ARTEMIS_API_PATHS,
  ImageResultSchema,
  ProductLookupSchema,
} from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { appPath, fetchJson } from '@ismou-workspace/web-kit';
import { z } from 'zod';

export function searchImages(query: string, count: number, signal?: AbortSignal) {
  const params = new URLSearchParams({ query, count: String(count) });
  return fetchJson(`${ARTEMIS_API_PATHS.imageSearch}?${params}`, z.array(ImageResultSchema), {
    signal,
  });
}

export function lookUpProduct(name: string, link: string | undefined, signal?: AbortSignal) {
  const params = new URLSearchParams({ name });
  if (link) params.set('link', link);
  return fetchJson(`${ARTEMIS_API_PATHS.productLookup}?${params}`, ProductLookupSchema, {
    signal,
  });
}

/** A picture of the web, as Artemis serves it. */
export function pictureUrl(pictureId: string) {
  return appPath(fillPath(ARTEMIS_API_PATHS.picture, { pictureId }));
}

/** A site's icon, as Artemis serves it; `undefined` for an address without a host. */
export function faviconUrl(pageUrl: string): string | undefined {
  try {
    const { protocol, hostname } = new URL(pageUrl);
    if (protocol !== 'https:' && protocol !== 'http:') return undefined;
    return appPath(fillPath(ARTEMIS_API_PATHS.favicon, { host: hostname }));
  } catch {
    return undefined;
  }
}
