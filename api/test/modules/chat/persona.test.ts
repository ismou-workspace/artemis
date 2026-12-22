import { ARTEMIS_API_PATHS, MEMORY_PERSONA_PATH } from '@ismou-workspace/artemis-contracts';
import { describe, expect, it } from 'vitest';
import { createArtemisTest } from '../../support/artemis-test-app';

/** Writes the persona file with its file tool, as Melious does, then answers. */
function scriptPersonaWrite(test: ReturnType<typeof createArtemisTest>, fileText: string) {
  test.melious.script.push(
    {
      blocks: [
        {
          type: 'tool_use',
          id: 'toolu_persona',
          name: 'write',
          input: { path: MEMORY_PERSONA_PATH, content: fileText },
        },
      ],
      stopReason: 'tool_use',
    },
    { blocks: [{ type: 'text', text: 'Noted.' }] },
  );
}

describe('the persona', () => {
  it('is the default one until the account writes its own, given whole in the first message', async () => {
    const test = createArtemisTest({ services: { melious: true, dormice: true } });
    const ada = test.signedIn();

    await test.send(ada, { kind: 'message', parentId: null, text: 'Hello.' });

    const [first] = test.melious.requests;
    const sent = JSON.stringify(first?.messages);
    expect(sent).toContain('<persona path=');
    expect(sent).toContain('Your name is Artemis.');
    expect(sent).toContain('You are in an SMS chat');
  });

  it('is sent again whole, at its next revision, once the account\u2019s file changes it', async () => {
    const test = createArtemisTest({ services: { melious: true, dormice: true } });
    const ada = test.signedIn();
    const { started, conversation } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Hello.',
    });

    scriptPersonaWrite(test, 'Be a pirate.');
    const turn = await test.send(
      ada,
      {
        kind: 'message',
        parentId: started.messageId,
        text: 'Change your ways.',
      },
      conversation.id,
    );

    test.melious.script.push({ blocks: [{ type: 'text', text: 'Arr.' }] });
    await test.send(
      ada,
      {
        kind: 'message',
        parentId: turn.started.messageId,
        text: 'Who are you?',
      },
      conversation.id,
    );

    const last = JSON.stringify(test.melious.requests.at(-1)?.messages);
    expect(last).toMatch(/persona path=\\"\/home\/user\/memory\/persona\.md\\" revision=\\"2\\"/);
    expect(last).toContain('Be a pirate.');
  });

  it('goes back to the default once the file is emptied', async () => {
    const test = createArtemisTest({ services: { melious: true, dormice: true } });
    const ada = test.signedIn();
    const { started, conversation } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Hello.',
    });

    scriptPersonaWrite(test, '   ');
    const turn = await test.send(
      ada,
      { kind: 'message', parentId: started.messageId, text: 'Silence.' },
      conversation.id,
    );

    test.melious.script.push({ blocks: [{ type: 'text', text: 'Hm.' }] });
    await test.send(
      ada,
      { kind: 'message', parentId: turn.started.messageId, text: 'Still there?' },
      conversation.id,
    );

    expect(JSON.stringify(test.melious.requests.at(-1)?.messages)).toContain(
      'Your name is Artemis.',
    );
  });

  it('is a file of memory like the others, shown and erased there', async () => {
    const test = createArtemisTest({ services: { melious: true, dormice: true } });
    const ada = test.signedIn();
    scriptPersonaWrite(test, 'Be brief.');
    await test.send(ada, { kind: 'message', parentId: null, text: 'Be brief from now on.' });

    const files = (await (await test.call('GET', ARTEMIS_API_PATHS.memoryFiles, ada)).json()) as {
      id: string;
      path: string;
    }[];
    const persona = files.find(({ path }) => path === MEMORY_PERSONA_PATH);
    expect(persona).toBeDefined();

    const erased = await test.call(
      'DELETE',
      `${ARTEMIS_API_PATHS.memoryFiles}/${persona?.id}`,
      ada,
    );
    expect(erased.status).toBe(204);
    // Erased, the persona is the default one again: the next look at the memory writes it back.
    const after = (await (await test.call('GET', ARTEMIS_API_PATHS.memoryFiles, ada)).json()) as {
      id: string;
      path: string;
    }[];
    const restored = after.find(({ path }) => path === MEMORY_PERSONA_PATH);
    expect(restored).toBeDefined();
    expect(restored?.id).toBe(persona?.id);
  });
});
