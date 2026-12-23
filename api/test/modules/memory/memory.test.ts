import {
  ARTEMIS_API_PATHS,
  MEMORY_PERSONA_FILE,
  type MemoryFile,
  type MemoryFileContent,
  TOOL_NAMES,
} from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PERSONA } from '../../../src/modules/memory/persona';
import { ADA, createArtemisTest, GRACE } from '../../support/artemis-test-app';

const filePath = (name: string) => fillPath(ARTEMIS_API_PATHS.memoryFile, { name });

type Test = ReturnType<typeof createArtemisTest>;

/** Every text the person's latest message gave, in the request at `index`. */
function latestTexts(test: Test, index: number) {
  const messages = (test.melious.requests[index]?.messages ?? []) as { content: unknown }[];
  const texts: string[] = [];
  JSON.stringify(messages.at(-1)?.content, (key, value) => {
    if (key === 'text' && typeof value === 'string') texts.push(value);
    return value;
  });
  return texts.join('\n');
}

/** Melious calls one memory tool, then answers. */
function scriptTool(test: Test, name: string, input: Record<string, unknown>) {
  test.melious.script.push(
    { blocks: [{ type: 'tool_use', id: `toolu_${name}`, name, input }], stopReason: 'tool_use' },
    { blocks: [{ type: 'text', text: 'Done.' }] },
  );
}

const listOf = async (test: Test, cookie: string) =>
  (await (await test.call('GET', ARTEMIS_API_PATHS.memoryFiles, cookie)).json()) as MemoryFile[];

const fileOf = async (test: Test, cookie: string, name: string) =>
  (await (await test.call('GET', filePath(name), cookie)).json()) as MemoryFileContent;

/** A conversation where each message has one memory tool called. */
function talk(test: Test, cookie: string) {
  let parentId: string | null = null;
  let conversationId: string | undefined;
  return async (tool?: [string, Record<string, unknown>]) => {
    if (tool) scriptTool(test, ...tool);
    const at = test.melious.requests.length;
    const { started } = await test.send(
      cookie,
      { kind: 'message', parentId, text: 'Go.' },
      conversationId,
    );
    parentId = started.messageId;
    conversationId = started.conversationId;
    return latestTexts(test, at);
  };
}

describe('memory', () => {
  it('is kept without any computer, written by its tools and named in the next message', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const say = talk(test, ada);

    const first = await say([
      TOOL_NAMES.memoryWrite,
      { file: 'work.md', content: 'Builds engines.' },
    ]);
    expect(first).toContain('<part name="persona.md" revision="1" loaded>');
    expect(first).toContain(DEFAULT_PERSONA);
    expect(first).not.toContain('work.md');

    const second = await say([
      TOOL_NAMES.memoryAppend,
      { file: 'work.md', content: 'Likes looms.' },
    ]);
    expect(second).toContain('<memory>\n<part name="work.md" revision="1" updated/>\n</memory>');

    const third = await say([
      TOOL_NAMES.memoryReplace,
      { file: 'work.md', old_string: 'engines', new_string: 'difference engines' },
    ]);
    expect(third).toContain('<part name="work.md" revision="2" updated/>');
    expect((await fileOf(test, ada, 'work.md')).content).toBe(
      'Builds difference engines.\nLikes looms.',
    );

    const fourth = await say([TOOL_NAMES.memoryDelete, { file: 'work.md' }]);
    expect(fourth).toContain('<part name="work.md" revision="3" updated/>');
    expect((await listOf(test, ada)).map(({ name }) => name)).toEqual([MEMORY_PERSONA_FILE]);

    expect(await say()).toContain('<part name="work.md" deleted/>');
    expect(await say()).not.toContain('<memory>');
  });

  it('gives the profile and the persona whole again once they change', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const say = talk(test, ada);
    await say([TOOL_NAMES.memoryWrite, { file: 'profile.md', content: 'A mathematician.' }]);

    const second = await say([
      TOOL_NAMES.memoryWrite,
      { file: MEMORY_PERSONA_FILE, content: 'Be a pirate.' },
    ]);
    expect(second).toContain(
      '<part name="profile.md" revision="1" loaded>\nA mathematician.\n</part>',
    );
    expect(second).not.toContain('name="persona.md"');

    const third = await say();
    expect(third).toContain('<part name="persona.md" revision="2" loaded>\nBe a pirate.\n</part>');
    expect(third).not.toContain('profile.md');
  });

  it('gives the default persona for an emptied file, and reads a file on demand', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const say = talk(test, ada);
    await say([TOOL_NAMES.memoryWrite, { file: MEMORY_PERSONA_FILE, content: '  ' }]);
    expect(await say([TOOL_NAMES.memoryRead, { file: MEMORY_PERSONA_FILE }])).toContain(
      DEFAULT_PERSONA,
    );
  });

  it('refuses a name with a folder', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const say = talk(test, ada);

    await say([TOOL_NAMES.memoryWrite, { file: '../secret.md', content: 'x' }]);

    expect(JSON.stringify(test.melious.requests.at(-1)?.messages)).toContain(
      'is not a name of a memory file',
    );
    expect((await listOf(test, ada)).map(({ name }) => name)).toEqual([MEMORY_PERSONA_FILE]);
  });

  it('is read, changed and erased by its owner only', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const say = talk(test, ada);
    await say([TOOL_NAMES.memoryWrite, { file: 'ada.md', content: 'Likes engines.' }]);

    expect(await fileOf(test, ada, 'ada.md')).toMatchObject({
      content: 'Likes engines.',
      revision: 1,
    });
    const written = await test.call('PUT', filePath('ada.md'), ada, { content: 'Likes looms.' });
    expect(await written.json()).toMatchObject({ name: 'ada.md', size: 12, revision: 2 });

    const grace = test.signedIn(GRACE);
    expect((await test.call('GET', filePath('ada.md'), grace)).status).toBe(404);

    expect((await test.call('DELETE', filePath('ada.md'), ada)).status).toBe(204);
    expect((await test.call('GET', filePath('ada.md'), ada)).status).toBe(404);
    expect((await test.call('DELETE', ARTEMIS_API_PATHS.memoryFiles, ada)).status).toBe(204);
    expect(test.storage.size).toBe(0);
  });

  it('reads the storage for a loaded file only when its revision changed', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn(ADA);
    const say = talk(test, ada);
    await say();
    // Nothing changed: the content isn't read, so a storage gone silent goes unnoticed.
    test.storage.clear();
    expect(await say()).not.toContain('<memory>');
  });
});
