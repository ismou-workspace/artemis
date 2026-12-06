import { type LookupAddress, lookup } from 'node:dns';
import type { LookupFunction } from 'node:net';
import ipaddr from 'ipaddr.js';
import { Agent, fetch as undiciFetch } from 'undici';

/** How many redirects a page may take to its address. */
const MAX_REDIRECTS = 5;

/** How long one fetch may take, redirects included. */
const FETCH_TIMEOUT_MS = 10_000;

/** What Artemis says it is to the sites it reads. */
const USER_AGENT = 'Mozilla/5.0 (compatible; Artemis)';

/** A refusal to reach an address off the public internet, or a page that broke a limit. */
export class PublicWebError extends Error {}

/** Whether an IP address is one of the public internet (no loopback, private network, link…). */
export function isPublicAddress(address: string): boolean {
  return ipaddr.isValid(address) && ipaddr.process(address).range() === 'unicast';
}

/**
 * The URL, if Artemis may fetch it: http or https, the usual ports, and never an address off the
 * public internet written as such (names are checked as they resolve).
 */
export function publicUrl(address: string): URL {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    throw new PublicWebError('Not a web address.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new PublicWebError('Only web addresses are fetched.');
  }
  if (url.port !== '' && url.port !== '80' && url.port !== '443') {
    throw new PublicWebError('Only the usual web ports are reached.');
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (ipaddr.isValid(host) && !isPublicAddress(host)) {
    throw new PublicWebError('This address is not on the public internet.');
  }
  return url;
}

/** Resolves names as usual, refusing any that leads off the public internet. */
const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, addresses: LookupAddress[]) => {
    if (error) {
      callback(error, '', 0);
      return;
    }
    const refused = addresses.find((entry) => !isPublicAddress(entry.address));
    const [first] = addresses;
    if (refused || !first) {
      callback(new PublicWebError(`${hostname} is not on the public internet.`), '', 0);
    } else if (options.all) {
      callback(null, addresses);
    } else {
      callback(null, first.address, first.family);
    }
  });
};

/** A page or a picture of the web, read whole. */
export interface WebResource {
  /** Where it was found, after redirects. */
  url: string;
  contentType: string;
  body: Uint8Array;
}

export interface WebRequest {
  accept: string;
  maxBytes: number;
}

/** What the gateway needs of a response: undici's and the global one both fit. */
export interface WebResponse {
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  body: (AsyncIterable<Uint8Array> & { cancel(): Promise<void> }) | null;
}

export type WebFetch = (
  url: string,
  init: { headers: Record<string, string>; redirect: 'manual'; signal: AbortSignal },
) => Promise<WebResponse>;

export interface PublicWebGatewayOptions {
  /** Outbound HTTP (tests). Defaults to undici's, on a connection that checks every address. */
  fetch?: WebFetch;
}

/**
 * The open web, as Artemis reaches it for pictures and product pages: public addresses only
 * (checked at every connection and every redirect), within a size and a time.
 */
export function createPublicWebGateway({ fetch }: PublicWebGatewayOptions = {}) {
  const dispatcher = new Agent({ connect: { lookup: publicLookup } });
  const send: WebFetch = fetch ?? ((url, init) => undiciFetch(url, { ...init, dispatcher }));

  /** Reads a body up to `maxBytes`, refusing a longer one. */
  async function readBody(response: WebResponse, maxBytes: number): Promise<Uint8Array> {
    const declared = Number(response.headers.get('content-length'));
    if (declared > maxBytes) throw new PublicWebError('The resource is too large.');
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of response.body ?? []) {
      size += chunk.byteLength;
      if (size > maxBytes) throw new PublicWebError('The resource is too large.');
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }

  return {
    async get(address: string, { accept, maxBytes }: WebRequest): Promise<WebResource> {
      const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
      let url = publicUrl(address);
      for (let redirects = 0; ; redirects++) {
        const response = await send(url.href, {
          headers: { accept, 'user-agent': USER_AGENT },
          redirect: 'manual',
          signal,
        });
        const location = response.headers.get('location');
        if (response.status >= 300 && response.status < 400 && location) {
          await response.body?.cancel();
          if (redirects >= MAX_REDIRECTS) throw new PublicWebError('Too many redirects.');
          url = publicUrl(new URL(location, url).href);
          continue;
        }
        if (!response.ok) {
          await response.body?.cancel();
          throw new PublicWebError(`The site answered ${response.status}.`);
        }
        return {
          url: url.href,
          contentType: response.headers.get('content-type') ?? '',
          body: await readBody(response, maxBytes),
        };
      }
    },
  };
}

export type PublicWebGateway = ReturnType<typeof createPublicWebGateway>;
