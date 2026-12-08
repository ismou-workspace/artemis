import {
  type ConversationSummary,
  SEARCH_KIND_COUNT,
  SEARCH_KINDS,
  SEARCH_PREVIEW_COUNT,
  type SearchKind,
  type SearchResultGroup,
  type SearchResults,
} from '@ismou-workspace/artemis-contracts';
import type { ConversationService } from '../conversations/conversation.service';
import type { MessageSearchRepository } from './message-search.repository';

/** The most words of a query searched: the others are left out. */
const MAX_QUERY_WORDS = 12;

/** A text compared the way people type it: lower case, without accents. */
export function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/** The words of a query, folded: what lies between them (spaces, punctuation) is no word. */
export function searchWords(query: string): string[] {
  return fold(query)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .slice(0, MAX_QUERY_WORDS);
}

/** An FTS5 query finding the texts holding each word, at a word's start (as they are typed). */
function fullTextQuery(words: readonly string[]): string {
  return words.map((word) => `"${word}"*`).join(' ');
}

export interface SearchServiceOptions {
  /** The account's conversations kept, latest first. */
  conversations: Pick<ConversationService, 'list'>;
  messages: Pick<MessageSearchRepository, 'list' | 'count'>;
}

/**
 * Search across the account's conversations kept (never the temporary ones): their titles, and
 * what people and the assistant wrote in them, lower case and without accents.
 */
export function createSearchService({ conversations, messages }: SearchServiceOptions) {
  function conversationGroup(
    accountId: string,
    words: readonly string[],
    limit: number,
  ): SearchResultGroup {
    const kept = conversations.list(accountId);
    const found: ConversationSummary[] =
      words.length === 0
        ? kept
        : kept.filter((conversation) => {
            const title = conversation.title === null ? '' : fold(conversation.title);
            return words.every((word) => title.includes(word));
          });
    return { kind: 'conversations', total: found.length, items: found.slice(0, limit) };
  }

  function messageGroup(
    accountId: string,
    words: readonly string[],
    limit: number,
  ): SearchResultGroup {
    const match = fullTextQuery(words);
    const total = messages.count(accountId, match);
    const items =
      limit > 0 && total > 0
        ? messages.list(accountId, match, limit).map((hit) => ({
            id: hit.id,
            conversation: { id: hit.conversationId, title: hit.conversationTitle },
            author: hit.author,
            createdAt: hit.createdAt.toISOString(),
            excerpt: hit.excerpt,
          }))
        : [];
    return { kind: 'messages', total, items };
  }

  return {
    /**
     * A group per kind, its first results (all kinds) or up to `SEARCH_KIND_COUNT` (the kind
     * asked for, the others giving their totals only). With no query, the latest conversations.
     */
    search(accountId: string, query: string, kind?: SearchKind): SearchResults {
      const trimmed = query.trim();
      const limitOf = (of: SearchKind) =>
        kind === undefined ? SEARCH_PREVIEW_COUNT : kind === of ? SEARCH_KIND_COUNT : 0;
      if (trimmed === '') {
        return { groups: [conversationGroup(accountId, [], limitOf('conversations'))] };
      }
      const words = searchWords(trimmed);
      return {
        groups: SEARCH_KINDS.map((of) => {
          if (words.length === 0) return { kind: of, total: 0, items: [] };
          return of === 'conversations'
            ? conversationGroup(accountId, words, limitOf(of))
            : messageGroup(accountId, words, limitOf(of));
        }),
      };
    },
  };
}

export type SearchService = ReturnType<typeof createSearchService>;
