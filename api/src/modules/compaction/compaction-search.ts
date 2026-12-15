import type { ChunkRecord } from './compaction.repository';
import { ledgerText } from './compaction-ledger';
import type { Turn } from './compaction-policy';
import { READ_RESULT_CHARACTERS, renderTurn } from './compaction-transcript';

/** How much of a summary `read_summary` gives back at once: the rest is the next part. */
export const READ_SUMMARY_CHARACTERS = 24_000;
/** How much of the compacted turns `read_turns` gives back at once. */
export const READ_TURNS_CHARACTERS = 36_000;
const EXCERPT_CHARACTERS = 240;

/** The words of a text or a query, lower case: a letter or a number, Unicode aware. */
function wordsOf(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

/** The words of a query, deduplicated: each is searched as a whole word. */
function termsOf(query: string): string[] {
  return [...new Set(wordsOf(query))];
}

/** How many times the query's words occur, as whole words, in a text. */
function scoreOf(text: string, terms: readonly string[]): number {
  const counts = new Map<string, number>();
  for (const word of wordsOf(text)) counts.set(word, (counts.get(word) ?? 0) + 1);
  return terms.reduce((score, term) => score + (counts.get(term) ?? 0), 0);
}

/** A window of text around the first word of the query found in it. */
function excerptOf(text: string, terms: readonly string[]): string {
  const lower = text.toLowerCase();
  const found = terms
    .map((term) => lower.indexOf(term))
    .filter((index) => index >= 0)
    .sort((a, b) => a - b)[0];
  if (found === undefined) return text.slice(0, EXCERPT_CHARACTERS);
  const start = Math.max(0, found - EXCERPT_CHARACTERS / 3);
  return `${start > 0 ? '…' : ''}${text.slice(start, start + EXCERPT_CHARACTERS)}`;
}

/** A summary found by a search. */
export interface SummaryHit {
  shortId: string;
  firstTurn: number;
  lastTurn: number;
  excerpt: string;
}

/**
 * The summaries of a path matching a query, best first (the most recent ones when the query is
 * empty). A summary matches with the words of the query found in its text, its keywords or its
 * ledger.
 */
export function searchSummaries(
  chunks: readonly ChunkRecord[],
  query: string,
  limit: number,
): SummaryHit[] {
  const terms = termsOf(query);
  const scored = chunks
    .map((chunk, index) => {
      const text = [
        chunk.small,
        chunk.detailed,
        chunk.keywords.join(' '),
        ledgerText(chunk.ledger),
      ].join('\n');
      return { chunk, index, score: terms.length === 0 ? 0 : scoreOf(text, terms), text };
    })
    .filter((entry) => terms.length === 0 || entry.score > 0)
    .sort((a, b) => b.score - a.score || b.index - a.index)
    .slice(0, limit);
  return scored.map(({ chunk, text }) => ({
    shortId: chunk.shortId,
    firstTurn: chunk.firstTurn,
    lastTurn: chunk.lastTurn,
    excerpt: terms.length === 0 ? chunk.small : excerptOf(text, terms),
  }));
}

/** One part of a summary's full text, with the ledger of what its turns did. */
export interface SummaryPart {
  text: string;
  part: number;
  parts: number;
}

/** The full text of a summary and its ledger, a part at a time (`part` counts from 1). */
export function readSummary(
  chunks: readonly ChunkRecord[],
  shortId: string,
  part: number,
): SummaryPart | undefined {
  const chunk = chunks.find((candidate) => candidate.shortId === shortId);
  if (!chunk) return undefined;
  const ledger = chunk.ledger.length > 0 ? ledgerText(chunk.ledger) : 'No tool calls.';
  const text = `${chunk.detailed}\n\n## What its turns did\n${ledger}`;
  const parts = Math.max(1, Math.ceil(text.length / READ_SUMMARY_CHARACTERS));
  const index = Math.min(Math.max(1, part), parts);
  const start = (index - 1) * READ_SUMMARY_CHARACTERS;
  return { text: text.slice(start, start + READ_SUMMARY_CHARACTERS), part: index, parts };
}

/** A compacted turn found by a search. */
export interface TurnHit {
  /** The person's message's id: what `read_turns` takes. */
  id: string;
  turn: number;
  excerpt: string;
}

/** The compacted turns whose text holds the query's words, best first. */
export function searchTurns(
  turns: readonly Turn[],
  firstTurn: number,
  query: string,
  limit: number,
): TurnHit[] {
  const terms = termsOf(query);
  if (terms.length === 0) return [];
  return turns
    .map((turn, offset) => {
      const text = renderTurn(turn, firstTurn + offset, READ_RESULT_CHARACTERS);
      return { turn, ordinal: firstTurn + offset, text, score: scoreOf(text, terms) };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || b.ordinal - a.ordinal)
    .slice(0, limit)
    .map(({ turn, ordinal, text }) => ({
      id: turn.person.id,
      turn: ordinal,
      excerpt: excerptOf(text, terms),
    }));
}

/** The verbatim text of the given turns (by their person's message or their answer), bounded. */
export function readTurns(
  turns: readonly Turn[],
  firstTurn: number,
  ids: readonly string[],
): { text: string; missing: string[] } {
  const wanted = new Set(ids);
  const found = new Set<string>();
  const parts: string[] = [];
  let size = 0;
  for (const [offset, turn] of turns.entries()) {
    if (!wanted.has(turn.person.id) && !wanted.has(turn.answer.id)) continue;
    found.add(turn.person.id);
    found.add(turn.answer.id);
    const text = renderTurn(turn, firstTurn + offset, READ_RESULT_CHARACTERS);
    if (size + text.length > READ_TURNS_CHARACTERS) {
      // A turn larger than the whole allowance is given in part; later ones wait for another call.
      const room = Math.max(0, READ_TURNS_CHARACTERS - size);
      if (parts.length === 0) parts.push(`${text.slice(0, READ_TURNS_CHARACTERS)}\n[cut]`);
      else if (room > 0) parts.push(`${text.slice(0, room)}\n[cut]`);
      else parts.push('[More turns were asked for than fit: ask for fewer ids at a time.]');
      break;
    }
    size += text.length;
    parts.push(text);
  }
  const missing = ids.filter((id) => !found.has(id));
  return { text: parts.join('\n\n'), missing };
}
