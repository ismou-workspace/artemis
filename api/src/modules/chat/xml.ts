/**
 * An attribute's value, quoted: names, titles and provider names are data written by people and
 * apps, so their `&`, `<`, `>` and quotes are escaped and they can't end their tag.
 */
export function escapeAttribute(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/** An element's body: `</` is written `<\/`, so the text can never close its element. */
export function escapeBody(value: string): string {
  return value.replaceAll('</', '<\\/');
}

/** A tag's attributes: those that are set, each quoted and escaped, with the space before each. */
export function attributesOf(attributes: Record<string, string | undefined>): string {
  return Object.entries(attributes)
    .flatMap(([name, value]) =>
      value === undefined ? [] : [` ${name}="${escapeAttribute(value)}"`],
    )
    .join('');
}

/** A size of bytes, as a person reads it. */
export function sizeOf(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
