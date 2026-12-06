import { describe, expect, it } from 'vitest';
import {
  createPublicWebGateway,
  isPublicAddress,
  PublicWebError,
  publicUrl,
  type WebFetch,
} from '../../../src/modules/visuals/public-web.gateway';

/** A site answering each address with what `pages` says. */
function siteFetch(pages: Record<string, { status: number; location?: string; body?: string }>) {
  const requested: string[] = [];
  const fetch: WebFetch = async (url) => {
    requested.push(url);
    const page = pages[url] ?? { status: 404 };
    const headers: Record<string, string> = { 'content-type': 'text/plain' };
    if (page.location) headers.location = page.location;
    const response = new Response(
      page.status >= 300 && page.status < 400 ? null : (page.body ?? ''),
      {
        status: page.status,
        headers,
      },
    );
    return {
      ok: response.ok,
      status: response.status,
      headers: response.headers,
      body: response.body,
    };
  };
  return { fetch, requested };
}

const REQUEST = { accept: '*/*', maxBytes: 100 };

describe('the public web', () => {
  it('is the public internet only', () => {
    expect(isPublicAddress('93.184.215.14')).toBe(true);
    expect(isPublicAddress('2606:4700::1111')).toBe(true);
    for (const address of [
      '127.0.0.1',
      '10.0.0.8',
      '192.168.1.1',
      '169.254.169.254',
      '::1',
      'fd00::1',
      '::ffff:127.0.0.1',
      '0.0.0.0',
      'example.org',
    ]) {
      expect(isPublicAddress(address), address).toBe(false);
    }
  });

  it('is reached at web addresses, on the usual ports', () => {
    expect(publicUrl('https://example.org/picture.jpg').href).toBe(
      'https://example.org/picture.jpg',
    );
    expect(publicUrl('http://example.org:80/').hostname).toBe('example.org');
    for (const address of [
      'not an address',
      'file:///etc/passwd',
      'ftp://example.org/',
      'https://example.org:8443/',
      'http://127.0.0.1/',
      'http://[::1]/',
      'http://169.254.169.254/latest/meta-data/',
    ]) {
      expect(() => publicUrl(address), address).toThrow(PublicWebError);
    }
  });

  it('follows redirects on the public internet only', async () => {
    const site = siteFetch({
      'https://example.org/a': { status: 301, location: '/b' },
      'https://example.org/b': { status: 200, body: 'found' },
      'https://example.org/private': { status: 302, location: 'http://10.0.0.1/' },
    });
    const web = createPublicWebGateway({ fetch: site.fetch });

    const found = await web.get('https://example.org/a', REQUEST);
    expect(found.url).toBe('https://example.org/b');
    expect(new TextDecoder().decode(found.body)).toBe('found');

    await expect(web.get('https://example.org/private', REQUEST)).rejects.toThrow(PublicWebError);
    expect(site.requested).not.toContain('http://10.0.0.1/');
  });

  it('gives up on endless redirects, errors, and what is too large', async () => {
    const site = siteFetch({
      'https://example.org/loop': { status: 302, location: '/loop' },
      'https://example.org/large': { status: 200, body: 'x'.repeat(101) },
    });
    const web = createPublicWebGateway({ fetch: site.fetch });

    await expect(web.get('https://example.org/loop', REQUEST)).rejects.toThrow(
      'Too many redirects.',
    );
    await expect(web.get('https://example.org/missing', REQUEST)).rejects.toThrow('404');
    await expect(web.get('https://example.org/large', REQUEST)).rejects.toThrow('too large');
  });
});
