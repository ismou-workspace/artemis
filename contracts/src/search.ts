import { z } from 'zod';
import { AgentSchema } from './agents';
import { ConversationSummarySchema } from './artemis-api';

/* Search across Artemis: the account's agents by name, its Artemis conversations by their title, and their messages. */

/**
 * What a search finds, in the order the results show: agents by their name, Artemis conversations
 * by their title, messages by what people and the assistant wrote in those conversations (not what
 * tools gave, nor the assistant's reasoning, nor the files attached). An agent's conversations are
 * found through their agent only.
 */
export const SEARCH_KINDS = ['agents', 'conversations', 'messages'] as const;

export const SearchKindSchema = z.enum(SEARCH_KINDS);

export type SearchKind = z.infer<typeof SearchKindSchema>;

/** How many results of each kind a search gives while it shows every kind. */
export const SEARCH_PREVIEW_COUNT = 5;

/** How many results a search narrowed to one kind gives. */
export const SEARCH_KIND_COUNT = 50;

export const MAX_SEARCH_QUERY_LENGTH = 200;

/** `GET ARTEMIS_API_PATHS.search`'s query. */
export const SearchQuerySchema = z.object({
  /** What people typed; empty, the latest conversations and agents. */
  q: z.string().trim().max(MAX_SEARCH_QUERY_LENGTH).default(''),
  /** The kind the results are narrowed to; none for every kind. */
  kind: SearchKindSchema.optional(),
});

export type SearchQuery = z.input<typeof SearchQuerySchema>;

/** A message found: who wrote it, when, in which conversation, and its words around the match. */
export const MessageResultSchema = z.object({
  id: z.string(),
  conversation: z.object({
    id: z.string(),
    /** `null` until the conversation is named. */
    title: z.string().nullable(),
  }),
  author: z.enum(['person', 'assistant']),
  createdAt: z.iso.datetime(),
  /** A few words of it around what matched, cut with "…" where they go on. */
  excerpt: z.string(),
});

export type MessageResult = z.infer<typeof MessageResultSchema>;

/** The agents found (by their name; with no query, the latest), latest first. */
export const AgentResultGroupSchema = z.object({
  kind: z.literal('agents'),
  /** How many match in all. */
  total: z.number().int().nonnegative(),
  items: z.array(AgentSchema),
});

/** The Artemis conversations found (by their title; with no query, the latest), latest first. */
export const ConversationResultGroupSchema = z.object({
  kind: z.literal('conversations'),
  /** How many match in all. */
  total: z.number().int().nonnegative(),
  items: z.array(ConversationSummarySchema),
});

/** The messages found, latest first. */
export const MessageResultGroupSchema = z.object({
  kind: z.literal('messages'),
  /** How many match in all. */
  total: z.number().int().nonnegative(),
  items: z.array(MessageResultSchema),
});

export const SearchResultGroupSchema = z.discriminatedUnion('kind', [
  AgentResultGroupSchema,
  ConversationResultGroupSchema,
  MessageResultGroupSchema,
]);

export type SearchResultGroup = z.infer<typeof SearchResultGroupSchema>;

/**
 * What a search found, a group per kind in `SEARCH_KINDS`' order: the first results of each
 * (`SEARCH_PREVIEW_COUNT`), or of the kind it is narrowed to (`SEARCH_KIND_COUNT`, the other
 * kinds keeping their totals and no items). With no query, the agents and the Artemis
 * conversations only.
 */
export const SearchResultsSchema = z.object({
  groups: z.array(SearchResultGroupSchema),
});

export type SearchResults = z.infer<typeof SearchResultsSchema>;
