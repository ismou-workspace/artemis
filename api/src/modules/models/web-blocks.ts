import type { ContentBlock, ContentBlockParam } from '@anthropic-ai/sdk/resources/messages';

/*
 * A provider's web tools run on its side. Artemis stores what they gave as the Messages
 * protocol's blocks, whichever the provider; the AI SDK speaks of them in camelCase. Claude's
 * results go back to it as they came (they hold encrypted content it reads).
 */

/** A provider's result, as stored; `input` when only the result says what the call asked. */
export interface HostedResult {
  block: ContentBlock;
  input?: Record<string, unknown>;
}

type Json = Record<string, unknown>;

const record = (value: unknown): Json =>
  typeof value === 'object' && value ? (value as Json) : {};

/** What OpenAI's search did (a search, or a page it opened) and the pages it found. */
export function openAiResult(toolUseId: string, result: unknown): HostedResult {
  const { action, sources } = record(result);
  const { query, queries, url } = record(action);
  const asked = Array.isArray(queries) ? queries.join(', ') : query;
  const pages = [url, ...(Array.isArray(sources) ? sources.map((s) => record(s).url) : [])];
  const content = [...new Set(pages.filter((page) => typeof page === 'string'))].map((page) => ({
    type: 'web_search_result',
    url: page,
    title: page,
    page_age: null,
    encrypted_content: '',
  }));
  return {
    block: {
      type: 'web_search_tool_result',
      tool_use_id: toolUseId,
      content,
    } as unknown as ContentBlock,
    ...(typeof asked === 'string' && asked !== ''
      ? { input: { query: asked } }
      : typeof url === 'string' && { input: { url } }),
  };
}

/** The result of a call of Claude's, from what the AI SDK says it gave (or why it failed). */
export function claudeResult(name: string, toolUseId: string, result: unknown): HostedResult {
  const value = record(result);
  const type = name === 'web_fetch' ? 'web_fetch_tool_result' : 'web_search_tool_result';
  let content: unknown;
  if (typeof value.errorCode === 'string' || !result) {
    content = { type: `${type}_error`, error_code: value.errorCode ?? 'unavailable' };
  } else if (name === 'web_fetch') {
    const document = record(value.content);
    const source = record(document.source);
    content = {
      type: 'web_fetch_result',
      url: value.url,
      retrieved_at: value.retrievedAt ?? null,
      content: {
        type: 'document',
        title: document.title ?? null,
        citations: document.citations,
        source: { type: source.type, media_type: source.mediaType, data: source.data },
      },
    };
  } else {
    content = (Array.isArray(result) ? result : []).map((entry) => {
      const found = record(entry);
      return {
        type: 'web_search_result',
        url: found.url,
        title: found.title ?? '',
        page_age: found.pageAge ?? null,
        encrypted_content: found.encryptedContent,
      };
    });
  }
  return { block: { type, tool_use_id: toolUseId, content } as unknown as ContentBlock };
}

/** What the AI SDK is given for a result block, to send it back to Claude. */
export function webResultOutput(block: ContentBlockParam) {
  const content = record((block as { content?: unknown }).content);
  const stored = (block as { content?: unknown }).content;
  if (typeof content.error_code === 'string') {
    return {
      type: 'error-json' as const,
      value: { type: String(content.type), errorCode: content.error_code },
    };
  }
  if (block.type === 'web_search_tool_result') {
    const results = (Array.isArray(stored) ? stored : []).map((entry) => {
      const found = record(entry);
      return {
        type: 'web_search_result',
        url: found.url,
        title: found.title ?? '',
        pageAge: found.page_age ?? null,
        encryptedContent: found.encrypted_content,
      };
    });
    return { type: 'json' as const, value: results as never };
  }
  const document = record(content.content);
  const source = record(document.source);
  const value = {
    type: 'web_fetch_result',
    url: content.url,
    retrievedAt: content.retrieved_at ?? null,
    content: {
      type: 'document',
      title: document.title ?? null,
      citations: document.citations,
      source: { type: source.type, mediaType: source.media_type, data: source.data },
    },
  };
  return { type: 'json' as const, value: value as never };
}
