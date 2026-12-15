/** Characters a URL may hold that a regular expression reads as its own syntax. */
const REGEXP_SYNTAX = /[.*+?^${}()|[\]\\]/g;

/**
 * Takes out what the model writes around the sources it cites: the parentheses wrapping a link
 * to a source, and the commas between several. `([Le Monde](u), [INSEE](v))` becomes
 * `[Le Monde](u) [INSEE](v)`, which the badges show alone. Only links to the answer's own sources
 * change: any other parenthesis or comma stays as written.
 */
export function unwrapCitations(markdown: string, sourceUrls: Iterable<string>): string {
  const urls = [...sourceUrls];
  if (urls.length === 0) return markdown;
  const alternatives = urls.map((url) => url.replace(REGEXP_SYNTAX, '\\$&')).join('|');
  const link = `\\[[^\\]\\n]*\\]\\((?:${alternatives})\\)`;
  return (
    markdown
      // Between two citations, the comma goes.
      .replace(new RegExp(`(${link})\\s*,\\s*(?=${link})`, 'g'), '$1 ')
      // A run of citations in parentheses loses them.
      .replace(new RegExp(`\\(\\s*((?:${link})(?:\\s+${link})*)\\s*\\)`, 'g'), '$1')
  );
}
