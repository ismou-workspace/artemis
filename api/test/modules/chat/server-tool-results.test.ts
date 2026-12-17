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

describe('what a tool of Melious gave', () => {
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

  it('is what a command printed, both streams together, with the files it made', () => {
    const outcome = serverToolOutcome(
      block({
        type: 'bash_code_execution_tool_result',
        tool_use_id: 'srv_1',
        content: {
          type: 'bash_code_execution_result',
          stdout: 'out',
          stderr: 'warn',
          return_code: 1,
          content: [{ file_id: 'file_a' }, { file_id: 'file_b' }],
        },
      }),
    );
    expect(outcome?.output).toMatchObject({ output: 'out\nwarn', exitCode: 1 });
    expect(outcome?.madeFileIds).toEqual(['file_a', 'file_b']);
  });

  it('is no output when a command printed nothing, and its error code when it failed', () => {
    const silent = serverToolOutcome(
      block({
        type: 'code_execution_tool_result',
        tool_use_id: 'srv_1',
        content: {
          type: 'code_execution_result',
          stdout: '',
          stderr: '',
          return_code: 0,
          content: [],
        },
      }),
    );
    expect(silent?.output).toMatchObject({ output: null, exitCode: 0 });

    const failed = serverToolOutcome(
      block({
        type: 'code_execution_tool_result',
        tool_use_id: 'srv_1',
        content: { type: 'code_execution_tool_result_error', error_code: 'unavailable' },
      }),
    );
    expect(failed?.output.error).toBe('unavailable');
  });

  it('keeps the output of code filtering the web to itself, with no error', () => {
    const outcome = serverToolOutcome(
      block({
        type: 'code_execution_tool_result',
        tool_use_id: 'srv_1',
        content: { type: 'encrypted_code_execution_result' },
      }),
    );
    expect(outcome?.output).toMatchObject({ output: null, exitCode: null, error: null });
  });

  it('is the text of a file the editor views, and its message when it failed', () => {
    expect(
      serverToolOutcome(
        block({
          type: 'text_editor_code_execution_tool_result',
          tool_use_id: 'srv_1',
          content: {
            type: 'text_editor_code_execution_view_result',
            file_type: 'text',
            content: 'hello',
          },
        }),
      )?.output.output,
    ).toBe('hello');
    expect(
      serverToolOutcome(
        block({
          type: 'text_editor_code_execution_tool_result',
          tool_use_id: 'srv_1',
          content: {
            type: 'text_editor_code_execution_view_result',
            file_type: 'image',
            content: '…',
          },
        }),
      )?.output.output,
    ).toBeNull();
    expect(
      serverToolOutcome(
        block({
          type: 'text_editor_code_execution_tool_result',
          tool_use_id: 'srv_1',
          content: {
            type: 'text_editor_code_execution_tool_result_error',
            error_code: 'file_not_found',
            error_message: 'No such file.',
          },
        }),
      )?.output.error,
    ).toBe('No such file.');
  });

  it('is nothing for a block that does not answer a tool', () => {
    expect(serverToolOutcome(block({ type: 'text', text: 'Hello' }))).toBeUndefined();
  });
});
