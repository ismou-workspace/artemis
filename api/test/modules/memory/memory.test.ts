import {
  ARTEMIS_API_PATHS,
  MEMORY_FOLDER,
  MEMORY_PERSONA_PATH,
  MEMORY_PROFILE_PATH,
  type MemoryFile,
  type MemoryFileContent,
  TOOL_NAMES,
} from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PERSONA } from '../../../src/modules/memory/persona';
import { ADA, createArtemisTest, GRACE } from '../../support/artemis-test-app';

const NOTES = `${MEMORY_FOLDER}/ada.md`;

const filePath = (fileId: string) => fillPath(ARTEMIS_API_PATHS.memoryFile, { fileId });

const computers = () => createArtemisTest({ services: { melious: true, dormice: true } });

/** Every text the person's latest message gave, in the request at `index`. */
function latestTexts(test: ReturnType<typeof computers>, index: number) {
  const messages = (test.melious.requests[index]?.messages ?? []) as { content: unknown }[];
  const texts: string[] = [];
  JSON.stringify(messages.at(-1)?.content, (key, value) => {
    if (key === 'text' && typeof value === 'string') texts.push(value);
    return value;
  });
  return texts.join('\n');
}

const listOf = async (test: ReturnType<typeof computers>, cookie: string) =>
  (await (await test.call('GET', ARTEMIS_API_PATHS.memoryFiles, cookie)).json()) as MemoryFile[];

const hello = { kind: 'message', parentId: null, text: 'Hello' } as const;

describe('memory', () => {
  it('is a folder of the computer, written as any file, and given with each message', async () => {
    const test = computers();
    const ada = test.signedIn();
    test.melious.script.push(
      {
        blocks: [
          {
            type: 'tool_use',
            id: 'toolu_memory',
            name: TOOL_NAMES.write,
            input: { path: NOTES, content: 'Likes engines.' },
          },
        ],
        stopReason: 'tool_use',
      },
      { blocks: [{ type: 'text', text: 'Noted.' }] },
    );
    const { started } = await test.send(ada, hello);

    expect(test.dormice.textOf(ADA.id, NOTES)).toBe('Likes engines.');
    expect(test.dormice.textOf(ADA.id, MEMORY_PERSONA_PATH)).toBe(DEFAULT_PERSONA);
    expect(latestTexts(test, 0)).toContain(
      `<memory_profile path="${MEMORY_PROFILE_PATH}" revision="1">\nNo profile yet.\n</memory_profile>`,
    );

    test.dormice.filesOf(ADA.id).set(MEMORY_PROFILE_PATH, Buffer.from('A mathematician.'));
    const next = test.melious.requests.length;
    await test.send(
      ada,
      { kind: 'message', parentId: started.messageId, text: 'Thanks.' },
      started.conversationId,
    );
    expect(latestTexts(test, next)).toContain(
      `<memory_profile path="${MEMORY_PROFILE_PATH}" revision="2">\n+ A mathematician.\n</memory_profile>`,
    );
    // The file the model wrote is listed from the next message on.
    expect(latestTexts(test, next)).toContain(
      `<memory_files revision="2">\n${NOTES}\n</memory_files>`,
    );
  });

  it('is read, changed and erased by its owner only', async () => {
    const test = computers();
    const ada = test.signedIn();
    test.dormice.filesOf(ADA.id).set(NOTES, Buffer.from('Likes engines.'));
    const file = (await listOf(test, ada)).find(({ path }) => path === NOTES);
    const path = filePath(file?.id ?? '');

    const read = await test.call('GET', path, ada);
    expect((await read.json()) as MemoryFileContent).toMatchObject({ content: 'Likes engines.' });
    const written = await test.call('PUT', path, ada, { content: 'Likes looms.' });
    expect(await written.json()).toMatchObject({ path: NOTES, size: 12 });
    expect(test.dormice.textOf(ADA.id, NOTES)).toBe('Likes looms.');

    const grace = test.signedIn(GRACE);
    expect((await test.call('GET', path, grace)).status).toBe(404);
    const outside = filePath(Buffer.from('/etc/passwd').toString('base64url'));
    expect((await test.call('GET', outside, ada)).status).toBe(404);

    expect((await test.call('DELETE', path, ada)).status).toBe(204);
    expect(test.dormice.textOf(ADA.id, NOTES)).toBeUndefined();
    expect((await test.call('DELETE', ARTEMIS_API_PATHS.memoryFiles, ada)).status).toBe(204);
    expect(test.dormice.filesOf(ADA.id).size).toBe(0);
  });

  it('does not stop a message when the computer does not answer', async () => {
    const test = computers();
    const ada = test.signedIn();
    test.dormice.down = true;

    await test.send(ada, hello);

    expect(latestTexts(test, 0)).toContain(DEFAULT_PERSONA);
    expect(latestTexts(test, 0)).not.toContain('<memory_profile');
  });

  it('does not exist without computers', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();

    await test.send(ada, hello);

    const tools = test.melious.requests[0]?.tools as { name: string }[];
    expect(tools.map(({ name }) => name)).not.toContain(TOOL_NAMES.bash);
    expect((await test.call('GET', ARTEMIS_API_PATHS.memoryFiles, ada)).status).toBe(503);
  });
});
