/**
 * Whether two maps hold the same entries, each compared field by field: the maps of an answer are
 * rebuilt for each chunk, their entries mostly not. Keeps the views of what did not change still.
 */
export function sameEntries<Entry extends object>(
  a: ReadonlyMap<string, Entry>,
  b: ReadonlyMap<string, Entry>,
): boolean {
  if (a === b) return true;
  if (a.size !== b.size) return false;
  for (const [key, entry] of a) {
    const other = b.get(key);
    if (!other) return false;
    for (const field of Object.keys(entry) as (keyof Entry)[]) {
      if (entry[field] !== other[field]) return false;
    }
  }
  return true;
}
