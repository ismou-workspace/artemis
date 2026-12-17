import {
  ARTEMIS_API_PATHS,
  MAX_MEMORY_FILE_LENGTH,
  MEMORY_PERSONA_PATH,
  MEMORY_PROFILE_PATH,
  type MemoryFile,
  type MemoryFileContent,
  TOOL_NAMES,
} from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import {
  createMemoryService,
  type MemoryCommand,
} from '../../../src/modules/memory/memory.service';
import { createMemoryFileRepository } from '../../../src/modules/memory/memory-file.repository';
import { DEFAULT_PERSONA } from '../../../src/modules/memory/persona';
import { createArtemisTest, GRACE } from '../../support/artemis-test-app';
import { answerOf } from '../../support/ui-messages';

const ACCOUNT = 'account';

/** The files but the persona, which every account's memory holds from its first touch. */
const withoutPersona = <File extends { path: string }>(files: readonly File[]) =>
  files.filter(({ path }) => path !== MEMORY_PERSONA_PATH);

/** The persona's size: the default one, until the account writes its own. */
const PERSONA_SIZE = DEFAULT_PERSONA.length;

/** The memory of one account, as Melious's memory tool reaches it. */
function setup() {
  const { database } = createArtemisTest();
  const memory = createMemoryService({ files: createMemoryFileRepository(database) });
  const run = (command: MemoryCommand) => memory.run(ACCOUNT, command);
  return { memory, run };
}

const filePath = (fileId: string) => fillPath(ARTEMIS_API_PATHS.memoryFile, { fileId });

describe("the memory tool's commands", () => {
  it('views the memory folder, then a file with its lines numbered', () => {
    const { run } = setup();

    expect(run({ command: 'view', path: '/memories' })).toEqual({
      text: `Here're the files and directories up to 2 levels deep in /memories, excluding hidden items and node_modules:\n${PERSONA_SIZE}\t/memories\n${PERSONA_SIZE}\t/memories/persona.md`,
      isError: false,
    });
    run({
      command: 'create',
      path: '/memories/ada.md',
      file_text: 'Likes engines.\nLives in London.',
    });
    run({ command: 'create', path: '/memories/work/notes.md', file_text: 'Babbage.' });

    expect(run({ command: 'view', path: '/memories/' }).text).toBe(
      `Here're the files and directories up to 2 levels deep in /memories, excluding hidden items and node_modules:\n${39 + PERSONA_SIZE}\t/memories\n31\t/memories/ada.md\n${PERSONA_SIZE}\t/memories/persona.md\n8\t/memories/work\n8\t/memories/work/notes.md`,
    );
    expect(run({ command: 'view', path: '/memories/ada.md' }).text).toBe(
      "Here's the content of /memories/ada.md with line numbers:\n     1\tLikes engines.\n     2\tLives in London.",
    );
    expect(run({ command: 'view', path: '/memories/ada.md', view_range: [2, -1] }).text).toBe(
      "Here's the content of /memories/ada.md with line numbers:\n     2\tLives in London.",
    );
    expect(run({ command: 'view', path: '/memories/ada.md', view_range: [3, 4] }).isError).toBe(
      true,
    );
    expect(run({ command: 'view', path: '/memories/none.md' })).toEqual({
      text: 'The path /memories/none.md does not exist. Please provide a valid path.',
      isError: true,
    });
  });

  it('creates and replaces files, never a folder', () => {
    const { run, memory } = setup();

    expect(run({ command: 'create', path: '/memories/a.md', file_text: 'One' })).toEqual({
      text: 'File created successfully at: /memories/a.md',
      isError: false,
    });
    run({ command: 'create', path: '/memories/a.md', file_text: 'Two' });
    expect(withoutPersona(memory.list(ACCOUNT)).map(({ path, size }) => ({ path, size }))).toEqual([
      { path: '/memories/a.md', size: 3 },
    ]);

    run({ command: 'create', path: '/memories/folder/b.md', file_text: 'B' });
    expect(run({ command: 'create', path: '/memories/folder', file_text: 'X' }).isError).toBe(true);
    expect(run({ command: 'create', path: '/memories', file_text: 'X' }).isError).toBe(true);
    expect(
      run({
        command: 'create',
        path: '/memories/long.md',
        file_text: 'a'.repeat(MAX_MEMORY_FILE_LENGTH + 1),
      }).isError,
    ).toBe(true);
  });

  it('edits a file where its text is once, or at a line', () => {
    const { run, memory } = setup();
    run({ command: 'create', path: '/memories/a.md', file_text: 'tea\ncoffee\ntea' });
    const content = () => {
      const file = memory.list(ACCOUNT).find(({ path }) => path === '/memories/a.md');
      return file ? memory.get(ACCOUNT, file.id).content : undefined;
    };

    expect(
      run({ command: 'str_replace', path: '/memories/a.md', old_str: 'tea', new_str: 'x' }),
    ).toEqual({
      text: 'No replacement was performed. Multiple occurrences of old_str `tea` in lines: 1, 3. Please ensure it is unique.',
      isError: true,
    });
    expect(run({ command: 'str_replace', path: '/memories/a.md', old_str: 'milk' }).isError).toBe(
      true,
    );
    expect(
      run({ command: 'str_replace', path: '/memories/a.md', old_str: 'coffee', new_str: 'cocoa' }),
    ).toEqual({ text: 'The memory file has been edited.', isError: false });

    expect(
      run({ command: 'insert', path: '/memories/a.md', insert_line: 1, insert_text: 'water' }),
    ).toEqual({ text: 'The file /memories/a.md has been edited.', isError: false });
    expect(content()).toBe('tea\nwater\ncocoa\ntea');
    expect(
      run({ command: 'insert', path: '/memories/a.md', insert_line: 9, insert_text: 'x' }).isError,
    ).toBe(true);
  });

  it('renames and deletes files and folders', () => {
    const { run, memory } = setup();
    run({ command: 'create', path: '/memories/work/a.md', file_text: 'A' });
    run({ command: 'create', path: '/memories/work/b.md', file_text: 'B' });
    run({ command: 'create', path: '/memories/c.md', file_text: 'C' });
    const paths = () => withoutPersona(memory.list(ACCOUNT)).map(({ path }) => path);

    expect(
      run({ command: 'rename', old_path: '/memories/work', new_path: '/memories/job' }),
    ).toEqual({
      text: 'Successfully renamed /memories/work to /memories/job',
      isError: false,
    });
    expect(paths()).toEqual(['/memories/c.md', '/memories/job/a.md', '/memories/job/b.md']);
    expect(
      run({ command: 'rename', old_path: '/memories/c.md', new_path: '/memories/job/a.md' })
        .isError,
    ).toBe(true);
    expect(
      run({ command: 'rename', old_path: '/memories/job', new_path: '/memories/job/inner' })
        .isError,
    ).toBe(true);

    expect(run({ command: 'delete', path: '/memories/job' })).toEqual({
      text: 'Successfully deleted /memories/job',
      isError: false,
    });
    expect(paths()).toEqual(['/memories/c.md']);
    expect(run({ command: 'delete', path: '/memories' }).isError).toBe(true);
    expect(run({ command: 'delete', path: '/memories/none.md' }).isError).toBe(true);
  });

  it('keeps every path in /memories', () => {
    const { run, memory } = setup();

    for (const path of [
      '/etc/passwd',
      '/memories/../etc/passwd',
      'memories/a.md',
      '/memoriesx/a',
    ]) {
      expect(run({ command: 'create', path, file_text: 'x' })).toEqual({
        text: `Error: ${path} is not in /memories: every path of memory is.`,
        isError: true,
      });
    }
    expect(
      run({ command: 'rename', old_path: '/memories/a.md', new_path: '/tmp/a.md' }).isError,
    ).toBe(true);
    expect(withoutPersona(memory.list(ACCOUNT))).toEqual([]);
  });

  it('keeps the persona as a file of memory: the default one until the account writes its own', () => {
    const { run, memory } = setup();
    const [persona] = memory.list(ACCOUNT);
    expect(persona).toMatchObject({ path: MEMORY_PERSONA_PATH, size: PERSONA_SIZE });
    expect(memory.get(ACCOUNT, persona?.id ?? '').content).toBe(DEFAULT_PERSONA);

    run({ command: 'create', path: MEMORY_PERSONA_PATH, file_text: 'Be a pirate.' });
    expect(memory.get(ACCOUNT, persona?.id ?? '').content).toBe('Be a pirate.');
  });
});

describe('memory', () => {
  /** Ada's first message, Melious writing down what it learned. */
  async function remembered() {
    const test = createArtemisTest();
    const ada = test.signedIn();
    test.melious.script.push(
      {
        blocks: [
          {
            type: 'tool_use',
            id: 'toolu_memory',
            name: TOOL_NAMES.memory,
            input: { command: 'create', path: '/memories/ada.md', file_text: 'Likes engines.' },
          },
        ],
        stopReason: 'tool_use',
      },
      { blocks: [{ type: 'text', text: 'Noted.' }] },
    );
    const sent = await test.send(ada, { kind: 'message', parentId: null, text: 'I like engines.' });
    return { test, ada, ...sent };
  }

  const listOf = async (test: ReturnType<typeof createArtemisTest>, cookie: string) =>
    withoutPersona(
      (await (
        await test.call('GET', ARTEMIS_API_PATHS.memoryFiles, cookie)
      ).json()) as MemoryFile[],
    );

  it('is written by Melious with its memory tool, and shown in the answer', async () => {
    const { test, ada, conversation } = await remembered();

    const tools = test.melious.requests[0]?.tools as { name: string; type?: string }[];
    expect(tools).toContainEqual(expect.objectContaining({ name: TOOL_NAMES.memory }));
    expect(test.melious.requests[1]?.messages).toContainEqual({
      role: 'user',
      content: [
        {
          type: 'tool_result',
          tool_use_id: 'toolu_memory',
          content: 'File created successfully at: /memories/ada.md',
        },
      ],
    });
    expect(answerOf(conversation).parts).toContainEqual(
      expect.objectContaining({
        type: `tool-${TOOL_NAMES.memory}`,
        input: { command: 'create', path: '/memories/ada.md', file_text: 'Likes engines.' },
      }),
    );
    expect((await listOf(test, ada)).map(({ path }) => path)).toEqual(['/memories/ada.md']);
  });

  it('starts each conversation with its profile, naming the other files', async () => {
    const { test, ada, started } = await remembered();
    /** Every text the person's latest message gives Melious, in the request at `index`. */
    const latestTexts = (index: number) => {
      const messages = (test.melious.requests[index]?.messages ?? []) as { content: unknown }[];
      const texts: string[] = [];
      JSON.stringify(messages.at(-1)?.content, (key, value) => {
        if (key === 'text' && typeof value === 'string') texts.push(value);
        return value;
      });
      return texts.join('\n');
    };
    expect(latestTexts(0)).toContain(
      `<memory_profile path="${MEMORY_PROFILE_PATH}" revision="1" others="">\nNo profile yet.\n</memory_profile>`,
    );

    const profile = 'Ada Lovelace, a mathematician.\nLikes short answers.';
    test.melious.script.push(
      {
        blocks: [
          {
            type: 'tool_use',
            id: 'toolu_profile',
            name: TOOL_NAMES.memory,
            input: { command: 'create', path: MEMORY_PROFILE_PATH, file_text: profile },
          },
        ],
        stopReason: 'tool_use',
      },
      { blocks: [{ type: 'text', text: 'Noted.' }] },
    );
    const later = test.melious.requests.length;
    const { started: written } = await test.send(
      ada,
      { kind: 'message', parentId: started.messageId, text: "I'm a mathematician." },
      started.conversationId,
    );
    // Only the other files changed (the first message wrote one): the profile's diff is empty.
    expect(latestTexts(later)).toContain(
      `<memory_profile path="${MEMORY_PROFILE_PATH}" revision="2" others="/memories/ada.md">\n\n</memory_profile>`,
    );

    // The profile is new since then: Melious is told its diff, at the next revision.
    const next = test.melious.requests.length;
    await test.send(
      ada,
      { kind: 'message', parentId: written.messageId, text: 'Thanks.' },
      started.conversationId,
    );
    expect(latestTexts(next)).toContain(
      `<memory_profile path="${MEMORY_PROFILE_PATH}" revision="3" others="/memories/ada.md">\n+ Ada Lovelace, a mathematician.\n+ Likes short answers.\n</memory_profile>`,
    );

    // A new conversation starts with the whole profile.
    const fresh = test.melious.requests.length;
    await test.send(ada, { kind: 'message', parentId: null, text: 'Hello' });
    expect(latestTexts(fresh)).toContain(
      `<memory_profile path="${MEMORY_PROFILE_PATH}" revision="1" others="/memories/ada.md">\n${profile}\n</memory_profile>`,
    );
  });

  it('reads the whole profile, however long it is', () => {
    const { memory, run } = setup();
    const profile = 'a'.repeat(5_000);
    run({ command: 'create', path: MEMORY_PROFILE_PATH, file_text: profile });

    expect(memory.current(ACCOUNT)).toEqual({ persona: DEFAULT_PERSONA, profile, paths: [] });
  });

  it('reads the persona the account wrote, the default one until it writes one or when it is empty', () => {
    const { memory, run } = setup();
    expect(memory.current(ACCOUNT)).toEqual({
      persona: DEFAULT_PERSONA,
      profile: undefined,
      paths: [],
    });

    run({ command: 'create', path: MEMORY_PERSONA_PATH, file_text: 'Be a pirate.\n' });
    expect(memory.current(ACCOUNT)).toEqual({
      persona: 'Be a pirate.',
      profile: undefined,
      paths: [],
    });

    run({ command: 'create', path: MEMORY_PERSONA_PATH, file_text: '  \n' });
    expect(memory.current(ACCOUNT).persona).toBe(DEFAULT_PERSONA);
  });

  it('is read, changed and erased by its owner only', async () => {
    const { test, ada } = await remembered();
    const [file] = await listOf(test, ada);
    const path = filePath(file?.id ?? '');

    const read = await test.call('GET', path, ada);
    expect(read.headers.get('cache-control')).toBe('no-store');
    expect((await read.json()) as MemoryFileContent).toMatchObject({
      path: '/memories/ada.md',
      content: 'Likes engines.',
    });
    const written = await test.call('PUT', path, ada, { content: 'Likes looms.' });
    expect(await written.json()).toMatchObject({ path: '/memories/ada.md', size: 12 });
    expect(
      (await test.call('PUT', path, ada, { content: 'a'.repeat(MAX_MEMORY_FILE_LENGTH + 1) }))
        .status,
    ).toBe(400);

    const grace = test.signedIn(GRACE);
    expect(await listOf(test, grace)).toEqual([]);
    expect((await test.call('GET', path, grace)).status).toBe(404);
    expect((await test.call('PUT', path, grace, { content: 'Mine.' })).status).toBe(404);
    expect((await test.call('DELETE', path, grace)).status).toBe(404);

    expect((await test.call('DELETE', path, ada)).status).toBe(204);
    expect(await listOf(test, ada)).toEqual([]);
  });

  it("is each person's own: Melious, talking with another, neither sees nor changes it", async () => {
    const { test, ada } = await remembered();
    const grace = test.signedIn(GRACE);
    test.melious.script.push(
      {
        blocks: [
          {
            type: 'tool_use',
            id: 'toolu_look',
            name: TOOL_NAMES.memory,
            input: { command: 'view', path: '/memories' },
          },
          {
            type: 'tool_use',
            id: 'toolu_write',
            name: TOOL_NAMES.memory,
            input: { command: 'create', path: '/memories/ada.md', file_text: 'Grace was here.' },
          },
        ],
        stopReason: 'tool_use',
      },
      { blocks: [{ type: 'text', text: 'Hello Grace.' }] },
    );

    await test.send(grace, { kind: 'message', parentId: null, text: 'Hello' });

    const messages = (test.melious.requests.at(-1)?.messages ?? []) as { content: unknown[] }[];
    const [looked] = messages.at(-1)?.content ?? [];
    expect(String((looked as { content: unknown }).content)).not.toContain('ada.md');
    const [adas] = await listOf(test, ada);
    const read = await test.call('GET', filePath(adas?.id ?? ''), ada);
    expect(((await read.json()) as MemoryFileContent).content).toBe('Likes engines.');
    expect((await listOf(test, grace)).map(({ path }) => path)).toEqual(['/memories/ada.md']);
  });

  it('is forgotten all at once', async () => {
    const { test, ada } = await remembered();

    expect((await test.call('DELETE', ARTEMIS_API_PATHS.memoryFiles, ada)).status).toBe(204);
    expect(await listOf(test, ada)).toEqual([]);
  });

  it('is always on: an account that had it off still gets the memory tool', async () => {
    const { test, ada } = await remembered();
    await test.call('PUT', ARTEMIS_API_PATHS.preferences, ada, {
      instructions: '',
      memory: false,
    });

    await test.send(ada, { kind: 'message', parentId: null, text: 'Hello' });
    const tools = test.melious.requests.at(-1)?.tools as { name: string }[];
    expect(tools.map(({ name }) => name)).toContain(TOOL_NAMES.memory);
  });
});
