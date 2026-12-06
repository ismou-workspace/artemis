import { FileType, type Sandbox } from 'e2b';
import { describe, expect, it } from 'vitest';
import { createToolRunner, type ToolRunnerOptions } from '../../../src/modules/chat/tool-runner';
import type { ExaClient } from '../../../src/modules/web-search/exa.client';

/** A sandbox whose files live in memory: only what the file tools use. */
function sandboxWith(files: Record<string, string | Uint8Array>) {
  const stored = new Map<string, Uint8Array>(
    Object.entries(files).map(([path, content]) => [
      path,
      typeof content === 'string' ? new TextEncoder().encode(content) : content,
    ]),
  );
  const sandbox = {
    files: {
      async getInfo(path: string) {
        const content = stored.get(path);
        if (!content) throw new Error(`${path} does not exist.`);
        return { type: FileType.FILE, size: content.byteLength };
      },
      async read(path: string) {
        const content = stored.get(path);
        if (!content) throw new Error(`${path} does not exist.`);
        return content;
      },
      async write(path: string, content: string | Uint8Array) {
        stored.set(path, typeof content === 'string' ? new TextEncoder().encode(content) : content);
      },
    },
  } as unknown as Sandbox;
  const text = (path: string) => new TextDecoder().decode(stored.get(path));
  return { sandbox, text };
}

function runnerFor(sandbox: Sandbox, options: Partial<ToolRunnerOptions> = {}) {
  return createToolRunner({
    settings: { find: () => undefined },
    exa: {} as ExaClient,
    files: { share: () => Promise.reject(new Error('Not shared in these tests.')) },
    memory: {
      enabledFor: () => false,
      search: () => Promise.resolve([]),
      ask: () => Promise.resolve(''),
    },
    projects: { save: () => Promise.reject(new Error('No project in these tests.')) },
    project: undefined,
    sandbox: { get: async () => ({ sandbox, renewed: false }) },
    accountId: 'account',
    conversationId: 'conversation',
    ...options,
  });
}

const signal = new AbortController().signal;

describe('editing a file in the sandbox', () => {
  it('replaces the one place old_text is', async () => {
    const { sandbox, text } = sandboxWith({ '/home/user/app.py': 'print("hi")\nprint("bye")\n' });
    const outcome = await runnerFor(sandbox).run(
      'edit_file',
      { path: 'app.py', old_text: 'print("hi")', new_text: 'print("hello, $&")' },
      signal,
    );
    expect(outcome.isError).toBe(false);
    expect(outcome.content).toBe('Edited /home/user/app.py.');
    expect(text('/home/user/app.py')).toBe('print("hello, $&")\nprint("bye")\n');
  });

  it('refuses old_text found nowhere, or more than once', async () => {
    const { sandbox, text } = sandboxWith({ '/home/user/notes.md': 'a\nb\na\n' });
    const runner = runnerFor(sandbox);
    const missing = await runner.run(
      'edit_file',
      { path: 'notes.md', old_text: 'c', new_text: 'd' },
      signal,
    );
    expect(missing.isError).toBe(true);
    expect(missing.content).toContain('not in /home/user/notes.md');
    const twice = await runner.run(
      'edit_file',
      { path: 'notes.md', old_text: 'a', new_text: 'd' },
      signal,
    );
    expect(twice.isError).toBe(true);
    expect(twice.content).toContain('2 times');
    expect(text('/home/user/notes.md')).toBe('a\nb\na\n');
  });

  it('refuses a binary file', async () => {
    const { sandbox } = sandboxWith({ '/home/user/data.bin': new Uint8Array([0, 159, 146, 150]) });
    const outcome = await runnerFor(sandbox).run(
      'edit_file',
      { path: 'data.bin', old_text: 'a', new_text: 'b' },
      signal,
    );
    expect(outcome.isError).toBe(true);
    expect(outcome.content).toContain('binary');
  });
});

describe('saving a file to the project', () => {
  it('keeps it in the project, and in the project folder of the sandbox', async () => {
    const { sandbox, text } = sandboxWith({ '/home/user/out/report.csv': 'a,b\n1,2\n' });
    const saved: { projectId: string; name: string; contentType: string }[] = [];
    const runner = runnerFor(sandbox, {
      project: { id: 'project', name: 'Garden' },
      projects: {
        async save(projectId, file) {
          saved.push({ projectId, name: file.name, contentType: file.contentType });
          return {
            id: 'file',
            name: file.name,
            contentType: file.contentType,
            size: file.content.byteLength,
            origin: 'assistant',
            updatedAt: new Date().toISOString(),
          };
        },
      },
    });

    const outcome = await runner.run('save_to_project', { path: 'out/report.csv' }, signal);

    expect(outcome.isError).toBe(false);
    expect(saved).toEqual([{ projectId: 'project', name: 'report.csv', contentType: 'text/csv' }]);
    expect(text('/home/user/project/report.csv')).toBe('a,b\n1,2\n');
  });

  it('is refused outside a project', async () => {
    const { sandbox } = sandboxWith({ '/home/user/report.csv': 'a' });
    const outcome = await runnerFor(sandbox).run('save_to_project', { path: 'report.csv' }, signal);
    expect(outcome.isError).toBe(true);
    expect(outcome.content).toBe('This conversation is not in a project.');
  });
});
