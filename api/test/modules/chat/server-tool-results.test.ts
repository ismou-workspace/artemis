import type { ContentBlock } from '@anthropic-ai/sdk/resources/messages';
import { describe, expect, it } from 'vitest';
import { serverToolOutcome, shorten } from '../../../src/modules/chat/server-tool-results';

/** A block as Melious sends it, as far as the outcome reads it. */
const block = (value: object) => value as unknown as ContentBlock;

describe('shorten', () => {
  it('keeps a short text, and a long one by its start and end, saying what was left out', () => {
    expect(shorten('short', 10)).toBe('short');
    const cut = shorten('a'.repeat(30) + 'b'.repeat(30), 20);
    expect(cut).toBe(`${'a'.repeat(10)}\n… (40 characters left out) …\n${'b'.repeat(10)}`);
  });
});

describe('what a tool of the provider gave', () => {
  it('is its sources for a web search, and why it failed when it did', () => {
    const found = serverToolOutcome(
      block({
        type: 'web_search_tool_result',
        tool_use_id: 'srv_1',
        content: [{ title: 'Engines', url: 'https://engines.test' }],
      }),
    );
    expect(found).toMatchObject({
      toolUseId: 'srv_1',
      output: { sources: [{ title: 'Engines', url: 'https://engines.test' }], error: null },
    });

    const failed = serverToolOutcome(
      block({
        type: 'web_search_tool_result',
        tool_use_id: 'srv_2',
        content: { type: 'web_search_tool_result_error', error_code: 'max_uses_exceeded' },
      }),
    );
    expect(failed?.output.error).toBe('max uses exceeded');
  });

  it('is the page read for a web fetch, or the failure', () => {
    expect(
      serverToolOutcome(
        block({
          type: 'web_fetch_tool_result',
          tool_use_id: 'srv_1',
          content: {
            type: 'web_fetch_result',
            url: 'https://page.test',
            content: { title: 'Page' },
          },
        }),
      )?.output.sources,
    ).toEqual([{ title: 'Page', url: 'https://page.test' }]);
    expect(
      serverToolOutcome(
        block({
          type: 'web_fetch_tool_result',
          tool_use_id: 'srv_1',
          content: { type: 'web_fetch_tool_result_error', error_code: 'url_not_accessible' },
        }),
      )?.output.error,
    ).toBe('url not accessible');
  });

  it('is nothing for a block that does not answer a tool', () => {
    expect(serverToolOutcome(block({ type: 'text', text: 'Hello' }))).toBeUndefined();
  });
});
