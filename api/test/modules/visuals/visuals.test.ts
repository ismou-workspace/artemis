import {
  ARTEMIS_API_PATHS,
  type ImageResult,
  type ProductLookup,
} from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import { createArtemisTest } from '../../support/artemis-test-app';

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const encoder = new TextEncoder();

const imagesPath = (query: string) =>
  `${ARTEMIS_API_PATHS.imageSearch}?${new URLSearchParams({ query, count: '2' })}`;
const productPath = (params: Record<string, string>) =>
  `${ARTEMIS_API_PATHS.productLookup}?${new URLSearchParams(params)}`;
const picturePath = (pictureId: string) => fillPath(ARTEMIS_API_PATHS.picture, { pictureId });

function setup() {
  const test = createArtemisTest({ services: { melious: true, brave: true } });
  return { test, ada: test.signedIn() };
}

describe('pictures of the web', () => {
  it('are found through Brave Search, once a day for the same query', async () => {
    const { test, ada } = setup();

    const response = await test.call('GET', imagesPath('Mont Saint-Michel'), ada);
    expect(response.status).toBe(200);
    const [image] = (await response.json()) as ImageResult[];
    expect(image).toMatchObject({
      title: 'Mont Saint-Michel',
      pageUrl: 'https://example.org/mont',
      width: 1200,
      height: 800,
    });
    expect(image?.pictureId).not.toBe(image?.thumbnailId);
    expect(test.brave.requests[0]?.searchParams.get('safesearch')).toBe('strict');

    await test.call('GET', imagesPath('mont saint-michel'), ada);
    expect(test.brave.requests).toHaveLength(1);
  });

  it('are served by Artemis, the browser never reaching the site', async () => {
    const { test, ada } = setup();
    test.web.pages.set('https://imgs.example.net/thumb.jpg', { type: 'image/jpeg', body: JPEG });
    const [image] = (await (
      await test.call('GET', imagesPath('Mont'), ada)
    ).json()) as ImageResult[];

    const picture = await test.call('GET', picturePath(image?.thumbnailId ?? ''), ada);

    expect(picture.status).toBe(200);
    expect(picture.headers.get('content-type')).toBe('image/jpeg');
    expect(picture.headers.get('cache-control')).toBe('private, max-age=86400');
    expect(picture.headers.get('content-security-policy')).toBe("default-src 'none'; sandbox");
    expect(new Uint8Array(await picture.arrayBuffer())).toEqual(JPEG);
    expect(test.web.requested).toEqual(['https://imgs.example.net/thumb.jpg']);
  });

  it('are refused when no picture a browser draws safely, or nowhere to be found', async () => {
    const { test, ada } = setup();
    test.web.pages.set('https://example.org/mont.jpg', {
      type: 'image/svg+xml',
      body: encoder.encode('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>'),
    });
    const [image] = (await (
      await test.call('GET', imagesPath('Mont'), ada)
    ).json()) as ImageResult[];

    expect((await test.call('GET', picturePath(image?.pictureId ?? ''), ada)).status).toBe(502);
    expect((await test.call('GET', picturePath(image?.thumbnailId ?? ''), ada)).status).toBe(502);
    expect((await test.call('GET', picturePath('unknown'), ada)).status).toBe(404);
  });

  it('need Brave Search', async () => {
    const test = createArtemisTest();
    expect((await test.call('GET', imagesPath('Mont'), test.signedIn())).status).toBe(503);
  });
});

describe('products', () => {
  it('show the picture their page names', async () => {
    const { test, ada } = setup();
    test.web.pages.set('https://shop.example.com/kettle', {
      type: 'text/html; charset=utf-8',
      body: encoder.encode(
        '<html><head><meta property="og:image" content="/kettle.jpg"></head></html>',
      ),
    });
    test.web.pages.set('https://shop.example.com/kettle.jpg', { type: 'image/jpeg', body: JPEG });

    const response = await test.call('GET', productPath({ name: 'Kettle' }), ada);

    const product = (await response.json()) as ProductLookup;
    expect(product.link).toBe('https://shop.example.com/kettle');
    expect(product.pictureId).not.toBeNull();
    const picture = await test.call('GET', picturePath(product.pictureId ?? ''), ada);
    expect(new Uint8Array(await picture.arrayBuffer())).toEqual(JPEG);
  });

  it('fall back on a picture Brave Search finds, when their page names none', async () => {
    const { test, ada } = setup();
    test.web.pages.set('https://imgs.example.net/thumb.jpg', { type: 'image/jpeg', body: JPEG });
    test.web.pages.set('https://example.org/mont.jpg', { type: 'image/jpeg', body: JPEG });

    const response = await test.call(
      'GET',
      productPath({ name: 'Kettle', link: 'https://shop.example.com/other' }),
      ada,
    );

    const product = (await response.json()) as ProductLookup;
    expect(product.link).toBe('https://shop.example.com/other');
    expect(test.brave.requests.map((url) => url.pathname)).toEqual(['/res/v1/images/search']);
    expect((await test.call('GET', picturePath(product.pictureId ?? ''), ada)).status).toBe(200);
  });

  it('never follow a page off the public internet', async () => {
    const { test, ada } = setup();

    const response = await test.call(
      'GET',
      productPath({ name: 'Router', link: 'http://192.168.1.1/admin' }),
      ada,
    );

    expect(response.status).toBe(200);
    expect(test.web.requested).toEqual([]);
  });
});

describe('site icons', () => {
  const faviconPath = (host: string) => fillPath(ARTEMIS_API_PATHS.favicon, { host });
  const ICO = new Uint8Array([0x00, 0x00, 0x01, 0x00]);

  it('are served by Artemis from the site’s /favicon.ico, kept a week', async () => {
    const { test, ada } = setup();
    test.web.pages.set('https://www.lemonde.fr/favicon.ico', { type: 'image/x-icon', body: ICO });

    const icon = await test.call('GET', faviconPath('www.lemonde.fr'), ada);

    expect(icon.status).toBe(200);
    expect(icon.headers.get('content-type')).toBe('image/x-icon');
    expect(icon.headers.get('cache-control')).toBe('private, max-age=604800');
    expect(icon.headers.get('content-security-policy')).toBe("default-src 'none'; sandbox");
    expect(new Uint8Array(await icon.arrayBuffer())).toEqual(ICO);
    expect(test.web.requested).toEqual(['https://www.lemonde.fr/favicon.ico']);
  });

  it('take DuckDuckGo’s icon for a site that refuses its own, and only then', async () => {
    const { test, ada } = setup();
    test.web.pages.set('https://icons.duckduckgo.com/ip3/www.iflscience.com.ico', {
      type: 'image/x-icon',
      body: ICO,
    });

    const icon = await test.call('GET', faviconPath('www.iflscience.com'), ada);

    expect(icon.status).toBe(200);
    expect(new Uint8Array(await icon.arrayBuffer())).toEqual(ICO);
    expect(test.web.requested).toEqual([
      'https://www.iflscience.com/favicon.ico',
      'https://icons.duckduckgo.com/ip3/www.iflscience.com.ico',
    ]);
  });

  it('are refused for what is no host, no icon, or no picture a browser draws safely', async () => {
    const { test, ada } = setup();
    test.web.pages.set('https://svg.example.org/favicon.ico', {
      type: 'image/svg+xml',
      body: encoder.encode('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>'),
    });

    expect((await test.call('GET', faviconPath('localhost'), ada)).status).toBe(400);
    expect((await test.call('GET', faviconPath('a_b.example'), ada)).status).toBe(400);
    expect((await test.call('GET', faviconPath('none.example.org'), ada)).status).toBe(404);
    expect((await test.call('GET', faviconPath('svg.example.org'), ada)).status).toBe(404);
    expect(test.web.requested).not.toContain('https://localhost/favicon.ico');
  });
});

describe('the keys of Brave Search', () => {
  const SECOND_KEY = 'brave-second-key-1111';
  const THIRD_KEY = 'brave-third-key-2222';
  const FIRST_KEY = 'brave-test-key-9012';

  /** Artemis's first key (from the environment), with two more set by an administrator. */
  async function withThreeKeys() {
    const { test, ada } = setup();
    const administrator = test.signedIn(undefined, true);
    const brave = fillPath(ARTEMIS_API_PATHS.service, { service: 'brave' });
    expect((await test.call('PUT', brave, administrator, { key: SECOND_KEY })).status).toBe(200);
    expect((await test.call('PUT', brave, administrator, { key: THIRD_KEY })).status).toBe(200);
    return { test, ada };
  }

  it('hands over to the next key when one has no credits left, and keeps the one that works', async () => {
    const { test, ada } = await withThreeKeys();
    test.brave.spent.add(FIRST_KEY);

    expect((await test.call('GET', imagesPath('first query'), ada)).status).toBe(200);
    expect(test.brave.keys.slice(-2)).toEqual([FIRST_KEY, SECOND_KEY]);

    // The next search goes straight to the key that works.
    expect((await test.call('GET', imagesPath('second query'), ada)).status).toBe(200);
    expect(test.brave.keys.at(-1)).toBe(SECOND_KEY);
  });

  it('hands back to the first key after the last one, and answers the credit error only when all are spent', async () => {
    const { test, ada } = await withThreeKeys();
    test.brave.spent.add(FIRST_KEY).add(SECOND_KEY);
    expect((await test.call('GET', imagesPath('third query'), ada)).status).toBe(200);
    expect(test.brave.keys.at(-1)).toBe(THIRD_KEY);

    // The third is spent too: the search hands back to the first, which has credits again.
    test.brave.spent.add(THIRD_KEY);
    test.brave.spent.delete(FIRST_KEY);
    expect((await test.call('GET', imagesPath('fourth query'), ada)).status).toBe(200);
    expect(test.brave.keys.at(-1)).toBe(FIRST_KEY);

    test.brave.spent.add(FIRST_KEY);
    expect((await test.call('GET', imagesPath('fifth query'), ada)).status).toBe(502);
  });
});
