import { SANDBOX_HOME } from './artemis-api';
import { SANDBOX_LINK_SCHEME } from './visual-blocks';

/** A path of the sandbox, absolute and normalized: a relative one starts at its home. */
export function sandboxPath(path: string): string {
  const absolute = path.startsWith('/') ? path : `${SANDBOX_HOME}/${path}`;
  const parts: string[] = [];
  for (const segment of absolute.split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') parts.pop();
    else parts.push(segment);
  }
  return `/${parts.join('/')}`;
}

/** The file of the sandbox a link of an answer points at; `undefined` for any other link. */
export function sandboxLinkPath(url: string): string | undefined {
  if (!url.startsWith(SANDBOX_LINK_SCHEME)) return undefined;
  const rest = url.slice(SANDBOX_LINK_SCHEME.length);
  let decoded = rest;
  try {
    decoded = decodeURIComponent(rest);
  } catch {
    // A `%` of the name itself: the path stands as written.
  }
  return decoded === '' ? undefined : sandboxPath(decoded);
}
