import { TOOL_NAMES } from '@ismou-workspace/artemis-contracts';
import { describe, expect, it, vi } from 'vitest';
import type { ChatTool } from '../../../src/modules/chat/chat-tools';
import { createToolRunner, type ToolRunnerOptions } from '../../../src/modules/chat/tool-runner';

const signal = new AbortController().signal;

/** A runner whose collaborators are stubs: each test replaces the one it drives. */
function runnerOf(overrides: Partial<ToolRunnerOptions> = {}) {
  const executeTool = vi.fn();
  const run = vi.fn(() => ({ text: 'Done.', isError: false }));
  const tools: ChatTool[] = [
    { name: TOOL_NAMES.webSearch, meliousSlug: 'web_search', input_schema: { type: 'object' } },
    { name: TOOL_NAMES.memory, input_schema: { type: 'object' } },
  ];
  const runner = createToolRunner({
    memory: { run },
    files: {} as ToolRunnerOptions['files'],
    settings: { find: () => undefined },
    openai: { drawImage: vi.fn() },
    melious: { executeTool },
    meliousApiKey: 'key',
    tools,
    accountId: 'account',
    conversationId: 'conversation',
    ...overrides,
  });
  return { runner, executeTool, run };
}

describe('the tool runner', () => {
  it('checks the input of a tool of Artemis before running it', async () => {
    const { runner, run } = runnerOf();

    const outcome = await runner.run(TOOL_NAMES.memory, { command: 'nope' }, signal, 'call-1');

    expect(outcome.isError).toBe(true);
    expect(outcome.content).toMatch(/^Invalid input: /);
    expect(run).not.toHaveBeenCalled();
  });

  it('runs a memory command, and tells a refusal as an error', async () => {
    const { runner, run } = runnerOf();
    const input = { command: 'view', path: '/memories' };

    expect(await runner.run(TOOL_NAMES.memory, input, signal, 'call-1')).toMatchObject({
      content: 'Done.',
      isError: false,
    });
    run.mockReturnValueOnce({ text: 'No such file.', isError: true });
    expect(await runner.run(TOOL_NAMES.memory, input, signal, 'call-2')).toMatchObject({
      content: 'No such file.',
      isError: true,
    });
  });

  it('runs a tool of Melious through its API, with the sources it found', async () => {
    const { runner, executeTool } = runnerOf();
    executeTool.mockResolvedValue({
      success: true,
      result: [{ title: 'Engines', url: 'https://engines.test' }, { url: 'https://bare.test' }, 7],
    });

    const outcome = await runner.run(TOOL_NAMES.webSearch, { query: 'engines' }, signal, 'call-1');

    expect(executeTool).toHaveBeenCalledWith('key', 'web_search', { query: 'engines' }, signal);
    expect(outcome.isError).toBe(false);
    expect(outcome.output.sources).toEqual([
      { title: 'Engines', url: 'https://engines.test' },
      { title: 'https://bare.test', url: 'https://bare.test' },
    ]);
  });

  it('tells Melious why its tool failed, whether it said so or threw', async () => {
    const { runner, executeTool } = runnerOf();
    executeTool.mockResolvedValueOnce({ success: false, error: 'Quota exceeded.' });
    executeTool.mockResolvedValueOnce({ success: false });
    executeTool.mockRejectedValueOnce(new Error('Network down.'));

    const call = () => runner.run(TOOL_NAMES.webSearch, {}, signal, 'call-1');

    expect((await call()).content).toBe('Quota exceeded.');
    expect((await call()).content).toBe("Melious's web_search tool failed.");
    expect(await call()).toMatchObject({ isError: true, content: 'Network down.' });
  });

  it('lets an abort through, rather than telling it as a tool error', async () => {
    const { runner, executeTool } = runnerOf();
    const controller = new AbortController();
    const reason = new Error('Stopped.');
    executeTool.mockImplementation(async () => {
      controller.abort(reason);
      throw reason;
    });

    await expect(runner.run(TOOL_NAMES.webSearch, {}, controller.signal, 'call-1')).rejects.toBe(
      reason,
    );
  });

  it('says a conversation started without the entity tools cannot reach them', async () => {
    const { runner } = runnerOf();

    const outcome = await runner.run(TOOL_NAMES.findEntities, {}, signal, 'call-1');

    expect(outcome.isError).toBe(true);
    expect(outcome.content).toContain('started without them');
  });

  it('names a tool it does not have', async () => {
    const { runner } = runnerOf();

    expect(await runner.run('teleport', {}, signal, 'call-1')).toMatchObject({
      isError: true,
      content: 'There is no tool named teleport.',
    });
  });

  it('does not draw once an administrator removed OpenAI', async () => {
    const { runner } = runnerOf();

    const outcome = await runner.run(
      TOOL_NAMES.generateImage,
      { prompt: 'A fox', name: 'fox.png' },
      signal,
      'call-1',
    );

    expect(outcome.isError).toBe(true);
    expect(outcome.content).toContain('removed OpenAI');
  });
});
