/** A file of a fake sandbox, by its absolute path. */
type Files = Map<string, Uint8Array>;

export const DORMICE_URL = 'http://dormice.test';

const word = (command: string, after: string) => {
  const found = new RegExp(`${after} '([^']*)'`).exec(command);
  return found?.[1] ?? '';
};

/**
 * The fake Dormice: sandboxes kept in memory. It knows the commands Artemis runs itself (memory's
 * listing and removals); any other gives what the test says (`output`).
 */
export function createFakeDormice() {
  const sandboxes = new Map<string, Files>();
  const state = {
    sandboxes,
    /** The commands run, in order. */
    commands: [] as string[],
    /** What a command of the model's gives. */
    output: { stdout: 'ok\n', stderr: '', exitCode: 0 },
    /** Whether it stopped answering. */
    down: false,
    destroyed: [] as string[],
    /** The files of an account's sandbox. */
    filesOf(accountId: string): Files {
      const name = `artemis-${accountId}`;
      const files = sandboxes.get(name) ?? new Map<string, Uint8Array>();
      sandboxes.set(name, files);
      return files;
    },
    /** A file's text, when it is there. */
    textOf(accountId: string, path: string): string | undefined {
      const bytes = state.filesOf(accountId).get(path);
      return bytes && new TextDecoder().decode(bytes);
    },
  };

  const run = (files: Files, command: string) => {
    state.commands.push(command);
    const done = { stdout: '', stderr: '', exitCode: 0 };
    if (command.startsWith('mkdir -p ')) {
      const folder = word(command, 'find');
      const lines = [...files]
        .filter(([path]) => path.startsWith(`${folder}/`))
        .map(([path, bytes]) => `${bytes.byteLength}\t1767000000.5\t${path}`);
      return { ...done, stdout: lines.join('\n') };
    }
    if (command.startsWith('rm ')) {
      const target = word(command, '--');
      for (const path of files.keys()) {
        if (path === target || path.startsWith(`${target}/`)) files.delete(path);
      }
      return done;
    }
    return state.output;
  };

  const fetch = (async (input, init) => {
    if (state.down) throw new TypeError('fetch failed');
    const verb = new URL(String(input)).pathname.slice(1);
    const body = JSON.parse(String(init?.body)) as {
      name: string;
      path: string;
      command: string;
      contentBase64: string;
    };
    if (verb === 'destroySandbox') {
      state.destroyed.push(body.name);
      return Response.json({ destroyed: sandboxes.delete(body.name) });
    }
    const files = sandboxes.get(body.name) ?? new Map<string, Uint8Array>();
    sandboxes.set(body.name, files);
    if (verb === 'acquireSandbox') return Response.json({ status: 'ready' });
    if (verb === 'execCommand') {
      const result = run(files, body.command);
      return Response.json({ ...result, stdoutTruncated: false, stderrTruncated: false });
    }
    if (verb === 'writeFile') {
      files.set(body.path, new Uint8Array(Buffer.from(body.contentBase64, 'base64')));
      return Response.json({ path: body.path });
    }
    const bytes = files.get(body.path);
    if (!bytes) return Response.json({ message: `No file at ${body.path}.` }, { status: 404 });
    return Response.json({
      path: body.path,
      contentBase64: Buffer.from(bytes).toString('base64'),
    });
  }) as typeof globalThis.fetch;

  return { state, fetch };
}
