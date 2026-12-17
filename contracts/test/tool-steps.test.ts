import { describe, expect, it } from 'vitest';
import { TOOL_STEP_MESSAGES } from '../src/client/tool-step-messages.ts';
import { describeToolStep, reachesEntities } from '../src/client/tool-steps.ts';
import { type ArtemisUIMessagePart, TOOL_NAMES } from '../src/index.ts';

const t = TOOL_STEP_MESSAGES.en;
const plural = (type: string) => (type ? `${type}s` : t.entities);

/** A call of a tool, its input given whole. */
const call = (tool: string, input: Record<string, unknown>, extra: object = {}) =>
  ({
    type: `tool-${tool}`,
    toolCallId: `call-${tool}`,
    state: 'input-available',
    input,
    ...extra,
  }) as unknown as ArtemisUIMessagePart & { type: `tool-${string}` };

const described = (tool: string, input: Record<string, unknown>, extra?: object) =>
  describeToolStep(call(tool, input, extra) as never, t, plural);

describe('the title of a step', () => {
  it('names the type an entity tool was given, its own or its entity’s', () => {
    expect(described(TOOL_NAMES.findEntities, { type: 'event' }).title).toBe(
      'Looked through your events',
    );
    expect(described(TOOL_NAMES.findEntities, { type: 'event', search: 'dentist' }).title).toBe(
      'Searched your events for “dentist”',
    );
    expect(described(TOOL_NAMES.readEntity, { ref: { type: 'note', id: '1' } }).title).toBe(
      'Read one of your notes',
    );
    expect(described(TOOL_NAMES.updateEntity, {}).title).toBe('Changed one of your entities');
  });

  it('says the site of a page read, or the address when it is none', () => {
    expect(described(TOOL_NAMES.webFetch, { url: 'https://example.org/a/b' }).title).toBe(
      'Read example.org',
    );
    expect(described(TOOL_NAMES.webFetch, { url: 'not an address' }).title).toBe(
      'Read not an address',
    );
  });

  it('shows a command whole when it has several lines, its first line as the title', () => {
    expect(described(TOOL_NAMES.bash, { command: 'ls' })).toMatchObject({
      icon: 'terminal',
      title: 'Ran ls',
      code: undefined,
    });
    expect(described(TOOL_NAMES.bash, { command: 'cd a\nls' })).toMatchObject({
      title: 'Ran cd a',
      code: 'cd a\nls',
    });
  });

  it('tells what a command of the file editor did, by the file’s name', () => {
    const editor = (command: string) =>
      described(TOOL_NAMES.textEditor, { command, path: '/work/out/report.md' });

    expect(editor('view')).toMatchObject({ icon: 'read', title: 'Opened report.md' });
    expect(editor('create')).toMatchObject({ icon: 'write', title: 'Wrote report.md' });
    expect(editor('str_replace')).toMatchObject({ icon: 'update', title: 'Edited report.md' });
  });

  it('tells what a command of the memory tool did, by the file’s name below the folder', () => {
    const memory = (input: Record<string, unknown>) => described(TOOL_NAMES.memory, input).title;

    expect(memory({ command: 'view', path: '/memories' })).toBe('Looked through its memory');
    expect(memory({ command: 'view', path: '/memories/profile.md' })).toBe('Recalled profile.md');
    expect(memory({ command: 'delete', path: '/memories/old.md' })).toBe('Forgot old.md');
    expect(
      memory({ command: 'rename', old_path: '/memories/a.md', new_path: '/memories/b.md' }),
    ).toBe('Renamed a.md to b.md in its memory');
    expect(memory({ command: 'create', path: '/memories/profile.md' })).toBe(
      'Remembered in profile.md',
    );
  });

  it('names a picture by the file kept, else by the name asked for', () => {
    const files = [{ name: 'fox-2.png' }];
    const output = { output: null, exitCode: null, sources: [], files, error: null };

    expect(
      described(
        TOOL_NAMES.generateImage,
        { name: 'fox.png' },
        { state: 'output-available', output },
      ).title,
    ).toBe('Drew fox-2.png');
    expect(described(TOOL_NAMES.generateImage, { name: 'fox.png' }).title).toBe('Drew fox.png');
  });

  it('writes a page action as words, and a tool it does not know by its name', () => {
    expect(described(TOOL_NAMES.pageAction, { action: 'show_date' }).title).toBe(
      'Acted on the page: show date',
    );
    expect(described('telepathy', {})).toEqual({ icon: 'tool', title: 'Used telepathy' });
  });
});

describe('reachesEntities', () => {
  it('is true once a step uses an entity tool, not for the web nor the page', () => {
    expect(reachesEntities([call(TOOL_NAMES.webSearch, {})])).toBe(false);
    expect(reachesEntities([call(TOOL_NAMES.pageAction, {})])).toBe(false);
    expect(reachesEntities([call(TOOL_NAMES.webSearch, {}), call(TOOL_NAMES.readEntity, {})])).toBe(
      true,
    );
  });
});
