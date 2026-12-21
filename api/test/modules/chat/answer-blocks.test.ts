import type { ContentBlock, Message } from '@anthropic-ai/sdk/resources/messages';
import { describe, expect, it } from 'vitest';
import {
  answerable,
  interruptedStep,
  keptBlocks,
  promptTokensOf,
  untilAborted,
} from '../../../src/modules/chat/answer-blocks';

const blocks = (...list: object[]) => list as unknown as ContentBlock[];
const noTimes = (count: number) => Array.from({ length: count }, () => null);

describe('what can be given to Melious again of blocks cut short', () => {
  it('drops a call of its own tools that got no result, and a thought that led to nothing', () => {
    const cut = blocks(
      { type: 'text', text: 'Looking.' },
      { type: 'server_tool_use', id: 'srv_done', name: 'web_search', input: {} },
      { type: 'web_search_tool_result', tool_use_id: 'srv_done', content: [] },
      { type: 'server_tool_use', id: 'srv_open', name: 'web_search', input: {} },
      { type: 'thinking', thinking: 'Hm.', signature: 's' },
    );

    const kept = answerable({ blocks: cut, times: noTimes(cut.length) });

    expect(kept.blocks.map((block) => block.type)).toEqual([
      'text',
      'server_tool_use',
      'web_search_tool_result',
    ]);
    expect(kept.times).toHaveLength(3);
  });

  it('keeps the text written so far, and only the other blocks that were whole', () => {
    const message = {
      content: blocks(
        { type: 'text', text: 'Partial' },
        { type: 'tool_use', id: 'a', name: 'memory', input: {} },
        { type: 'text', text: '' },
      ),
    } as unknown as Message;

    const kept = keptBlocks(message, new Set(), []);

    expect(kept.blocks).toEqual([{ type: 'text', text: 'Partial' }]);
    expect(keptBlocks(message, new Set([1]), []).blocks.map(({ type }) => type)).toEqual([
      'text',
      'tool_use',
    ]);
    expect(keptBlocks(undefined, new Set(), []).blocks).toEqual([]);
  });
});

describe('the step of a request cut short', () => {
  it('answers its calls of Artemis’s tools as never run, but not the ones answered', () => {
    const cut = blocks(
      { type: 'tool_use', id: 'done', name: 'memory', input: {} },
      { type: 'tool_use', id: 'lost', name: 'memory', input: {} },
    );
    const answered = { type: 'tool_result' as const, tool_use_id: 'done', content: 'ok' };

    const step = interruptedStep(
      { blocks: cut, times: noTimes(2) },
      { results: [answered], fileIds: ['file-1'] },
    );

    expect(step?.results).toEqual([
      answered,
      expect.objectContaining({ tool_use_id: 'lost', is_error: true }),
    ]);
    expect(step?.outputs.lost?.error).toBe('The answer was stopped before this tool ran.');
    expect(step?.outputs.done).toBeUndefined();
    expect(step?.fileIds).toEqual(['file-1']);
  });

  it('is no step when nothing was kept', () => {
    expect(interruptedStep({ blocks: [], times: [] })).toBeUndefined();
  });
});

describe('promptTokensOf', () => {
  it('adds what was read fresh, from the cache, and into it', () => {
    expect(
      promptTokensOf({
        input_tokens: 10,
        cache_read_input_tokens: 200,
        cache_creation_input_tokens: 3,
      } as never),
    ).toBe(213);
    expect(
      promptTokensOf({
        input_tokens: 10,
        output_tokens: 1,
        cache_read_input_tokens: 0,
        cache_creation_input_tokens: 0,
      }),
    ).toBe(10);
  });
});

describe('untilAborted', () => {
  it('gives the value, or the reason of an abort that comes first', async () => {
    expect(await untilAborted(Promise.resolve(1), new AbortController().signal)).toBe(1);

    const controller = new AbortController();
    const waiting = untilAborted(new Promise<number>(() => {}), controller.signal);
    controller.abort(new Error('Stopped.'));
    await expect(waiting).rejects.toThrow('Stopped.');

    const aborted = new AbortController();
    aborted.abort(new Error('Already.'));
    await expect(untilAborted(Promise.resolve(1), aborted.signal)).rejects.toThrow('Already.');
  });
});
