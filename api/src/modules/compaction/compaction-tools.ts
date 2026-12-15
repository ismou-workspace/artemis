import { TOOL_NAMES } from '@ismou-workspace/artemis-contracts';
import { z } from 'zod';
import { type ToolHandler, withInput } from '../chat/tool-input';
import { failed, succeeded } from '../chat/tool-outcome';
import type { CompactionScope } from './compaction.service';

const SHORT_ID = z
  .string()
  .regex(/^s-[a-z0-9]{5}$/, 'A summary id, such as s-4f2k9.')
  .describe('The id of a summary, as shown in the conversation memory (`s-4f2k9`).');

const LIMIT = z.number().int().min(1).max(10).default(5);

export const SearchSummariesSchema = z.object({
  query: z
    .string()
    .max(500)
    .default('')
    .describe('Words of the topic to find. Empty lists the latest summaries.'),
  limit: LIMIT,
});

export const ReadSummarySchema = z.object({
  id: SHORT_ID,
  part: z
    .number()
    .int()
    .min(1)
    .default(1)
    .describe('The part of the text to read, from 1: a long summary has several.'),
});

export const SearchTurnsSchema = z.object({
  query: z.string().min(1).max(500).describe('Words that the compacted turns use.'),
  limit: LIMIT,
});

export const ReadTurnsSchema = z.object({
  ids: z
    .array(z.string().min(1).max(64))
    .min(1)
    .max(10)
    .describe('The ids of compacted turns: the ids that search_turns gives.'),
});

/**
 * The tools of the compacted history. They run locally, on the path of the answer only, and say
 * what they found so the model can go on.
 */
export function createCompactionTools(
  scope: CompactionScope,
): Readonly<Record<string, ToolHandler>> {
  const noSummaries = 'This conversation has no compacted turns yet.';
  return {
    [TOOL_NAMES.searchSummaries]: withInput(SearchSummariesSchema, ({ query, limit }) => {
      if (!scope.hasSummaries) return failed(noSummaries);
      const hits = scope.searchSummaries(query, limit);
      if (hits.length === 0) return succeeded('No summary matches.');
      return succeeded(
        hits
          .map((hit) => `${hit.shortId} (turns ${hit.firstTurn}-${hit.lastTurn}): ${hit.excerpt}`)
          .join('\n'),
      );
    }),
    [TOOL_NAMES.readSummary]: withInput(ReadSummarySchema, ({ id, part }) => {
      if (!scope.hasSummaries) return failed(noSummaries);
      const found = scope.readSummary(id, part);
      if (!found) return failed(`There is no summary “${id}” in this conversation.`);
      const header = `Summary ${id}, part ${found.part} of ${found.parts}:`;
      return succeeded(`${header}\n${found.text}`);
    }),
    [TOOL_NAMES.searchTurns]: withInput(SearchTurnsSchema, ({ query, limit }) => {
      if (!scope.hasSummaries) return failed(noSummaries);
      const hits = scope.searchTurns(query, limit);
      if (hits.length === 0) return succeeded('No compacted turn matches.');
      return succeeded(
        hits.map((hit) => `${hit.id} (turn ${hit.turn}): ${hit.excerpt}`).join('\n'),
      );
    }),
    [TOOL_NAMES.readTurns]: withInput(ReadTurnsSchema, ({ ids }) => {
      if (!scope.hasSummaries) return failed(noSummaries);
      const { text, missing } = scope.readTurns(ids);
      if (!text) return failed(`No compacted turn has these ids: ${missing.join(', ')}.`);
      const note = missing.length > 0 ? `\n[Not found: ${missing.join(', ')}]` : '';
      return succeeded(`${text}${note}`);
    }),
  };
}
