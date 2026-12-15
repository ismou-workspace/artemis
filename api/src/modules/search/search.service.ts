import {
  SEARCH_KIND_COUNT,
  SEARCH_KINDS,
  SEARCH_PREVIEW_COUNT,
  type SearchKind,
  type SearchResultGroup,
  type SearchResults,
} from '@ismou-workspace/artemis-contracts';
import type { AgentService } from '../agents/agent.service';
import type { ConversationService } from '../conversations/conversation.service';
import type { MessageSearchRepository } from './message-search.repository';

/** The most words of a query searched: the others are left out. */
const MAX_QUERY_WORDS = 12;

/** A text compared the way people type it: lower case, without accents. */
function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/** The words of a query, folded: what lies between them (spaces, punctuation) is no word. */
function searchWords(query: string): string[] {
  return fold(query)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .slice(0, MAX_QUERY_WORDS);
}

/** An FTS5 query finding the texts holding each word, at a word's start (as they are typed). */
function fullTextQuery(words: readonly string[]): string {
  return words.map((word) => `"${word}"*`).join(' ');
}

/** Whether a text holds every word of a query (none: any text does). */
function holdsWords(text: string, words: readonly string[]): boolean {
  const folded = fold(text);
  return words.every((word) => folded.includes(word));
}

export interface SearchServiceOptions {
  agents: Pick<AgentService, 'list'>;
  /** The account's Artemis conversations, latest first. */
  conversations: Pick<ConversationService, 'list'>;
  messages: Pick<MessageSearchRepository, 'list' | 'count'>;
}

/**
 * Search across the account's agents (by their name), its Artemis conversations (by their title)
 * and what people and the assistant wrote in those conversations, lower case and without accents.
 */
export function createSearchService({ agents, conversations, messages }: SearchServiceOptions) {
  function agentGroup(
    accountId: string,
    words: readonly string[],
    limit: number,
  ): SearchResultGroup {
    const found = agents.list(accountId).filter((agent) => holdsWords(agent.name, words));
    return { kind: 'agents', total: found.length, items: found.slice(0, limit) };
  }

  function conversationGroup(
    accountId: string,
    words: readonly string[],
    limit: number,
  ): SearchResultGroup {
    const found = conversations
      .list(accountId)
      .filter((conversation) => holdsWords(conversation.title ?? '', words));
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
     * asked for, the others giving their totals only). With no query, the latest agents and
     * Artemis conversations.
     */
    search(accountId: string, query: string, kind?: SearchKind): SearchResults {
      const limitOf = (of: SearchKind) =>
        kind === undefined ? SEARCH_PREVIEW_COUNT : kind === of ? SEARCH_KIND_COUNT : 0;
      if (query.trim() === '') {
        return {
          groups: [
            agentGroup(accountId, [], limitOf('agents')),
            conversationGroup(accountId, [], limitOf('conversations')),
          ],
        };
      }
      const words = searchWords(query);
      return {
        groups: SEARCH_KINDS.map((of): SearchResultGroup => {
          if (words.length === 0) return { kind: of, total: 0, items: [] };
          if (of === 'agents') return agentGroup(accountId, words, limitOf(of));
          if (of === 'conversations') return conversationGroup(accountId, words, limitOf(of));
          return messageGroup(accountId, words, limitOf(of));
        }),
      };
    },
  };
}

export type SearchService = ReturnType<typeof createSearchService>;
