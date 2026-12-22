import {
  ARTEMIS_API_PATHS,
  type Conversation,
  TOOL_NAMES,
} from '@ismou-workspace/artemis-contracts';
import { describe, expect, it } from 'vitest';
import { sharedPathsOf } from '../../../src/modules/chat/shared-files';
import { ADA, createArtemisTest, type ScriptedBlock } from '../../support/artemis-test-app';
import { DORMICE_URL } from '../../support/fake-dormice';
import { ITEM_TYPE } from '../../support/fake-entity-core';
import { answerOf } from '../../support/ui-messages';

const computers = () => createArtemisTest({ services: { melious: true, dormice: true } });

const hello = { kind: 'message', parentId: null, text: 'Hello' } as const;

let calls = 0;

const call = (name: string, input: Record<string, unknown>): ScriptedBlock => ({
  type: 'tool_use',
  id: `toolu_${++calls}`,
  name,
  input,
});

/** One request calling the tools, one saying it is done. */
function script(test: ReturnType<typeof computers>, ...blocks: ScriptedBlock[]) {
  test.melious.script.push(
    { blocks, stopReason: 'tool_use' },
    { blocks: [{ type: 'text', text: 'Done.' }] },
  );
}

/** What the model was given back for its calls. */
const resultsOf = (test: ReturnType<typeof computers>) =>
  JSON.stringify(((test.melious.requests[1]?.messages ?? []) as unknown[]).at(-1));

describe("the person's computer", () => {
  it('runs commands, and writes, edits and reads files', async () => {
    const test = computers();
    test.dormice.output = { stdout: '42\n', stderr: 'careful', exitCode: 3 };
    script(
      test,
      call(TOOL_NAMES.bash, { command: 'python answer.py' }),
      call(TOOL_NAMES.write, { path: 'notes.md', content: 'tea\ncoffee\n' }),
      call(TOOL_NAMES.edit, { path: 'notes.md', old_string: 'coffee', new_string: 'cocoa $&' }),
      call(TOOL_NAMES.read, { path: '/home/user/notes.md', offset: 2 }),
    );

    const { conversation } = await test.send(test.signedIn(), hello);

    expect(test.dormice.commands).toContain('python answer.py');
    expect(test.dormice.textOf(ADA.id, '/home/user/notes.md')).toBe('tea\ncocoa $&\n');
    expect(resultsOf(test)).toContain('Exit code 3');
    expect(resultsOf(test)).toContain('2\\tcocoa $&');
    expect(answerOf(conversation).parts[0]).toMatchObject({
      type: `tool-${TOOL_NAMES.bash}`,
      output: { exitCode: 3 },
    });
  });

  it('reaches a conversation started before it was set up, at its next answer', async () => {
    const test = createArtemisTest();
    const administrator = test.signedIn(ADA, true);
    const request = () => {
      const last = test.melious.requests.at(-1);
      return {
        system: String(last?.system),
        tools: ((last?.tools ?? []) as { name: string }[]).map(({ name }) => name),
      };
    };
    const { started, conversation } = await test.send(administrator, hello);
    expect(request().tools).not.toContain(TOOL_NAMES.bash);
    expect(request().system).not.toContain('## Memory');

    await test.call('PUT', '/api/settings/services/dormice', administrator, {
      key: 'dormice-test-token',
      url: DORMICE_URL,
    });
    await test.send(
      administrator,
      { kind: 'message', parentId: answerOf(conversation).id, text: 'Again' },
      started.conversationId,
    );

    expect(request().tools).toContain(TOOL_NAMES.bash);
    expect(request().system).toContain('## Memory');
    expect(JSON.stringify(test.melious.requests.at(-1)?.messages)).toContain('<memory_profile');
  });

  it('gets the files people attach', async () => {
    const test = computers();
    const ada = test.signedIn();
    const file = (await (
      await test.upload(ada, new File(['a,b'], 'data.csv', { type: 'text/csv' }))
    ).json()) as { id: string };

    await test.send(ada, { ...hello, fileIds: [file.id] });

    const path = `/home/user/attachments/${file.id}/data.csv`;
    expect(test.dormice.textOf(ADA.id, path)).toBe('a,b');
    const sent = JSON.stringify(test.melious.requests[0]?.messages);
    expect(sent).toContain(`path=\\"${path}\\"`);
    // The path only: the model opens it on the computer.
    expect(sent).not.toContain('a,b');
  });

  it('moves files larger than it takes at once, piece by piece', async () => {
    const test = computers();
    const ada = test.signedIn();
    const large = new Uint8Array(20 * 1024 * 1024).fill(97);
    const file = (await (
      await test.upload(ada, new File([large], 'large.bin', { type: 'application/octet-stream' }))
    ).json()) as { id: string };
    test.dormice.filesOf(ADA.id).set('/home/user/back.bin', large);
    test.melious.script.push({
      blocks: [{ type: 'text', text: '[Back](sandbox:/home/user/back.bin)' }],
    });

    const { conversation } = await test.send(ada, { ...hello, fileIds: [file.id] });

    const written = test.dormice.filesOf(ADA.id).get(`/home/user/attachments/${file.id}/large.bin`);
    expect(written?.byteLength).toBe(large.byteLength);
    expect(answerOf(conversation).parts.find((part) => part.type === 'data-file')).toMatchObject({
      data: { file: { name: 'back.bin', size: large.byteLength } },
    });
    // The pieces are gone once the file is whole.
    expect([...test.dormice.filesOf(ADA.id).keys()].some((path) => path.startsWith('/tmp/'))).toBe(
      false,
    );
  });

  it('keeps a copy of the files an answer links to, shown with it', async () => {
    const test = computers();
    const ada = test.signedIn();
    test.dormice.filesOf(ADA.id).set('/home/user/the report.txt', Buffer.from('Results.'));
    test.melious.script.push({
      blocks: [
        {
          type: 'text',
          text: '[Report](sandbox:/home/user/the%20report.txt) and [gone](sandbox:/home/user/no.pdf)',
        },
      ],
    });

    const { conversation } = await test.send(ada, hello);

    const files = answerOf(conversation).parts.filter((part) => part.type === 'data-file');
    expect(files).toMatchObject([
      { data: { path: '/home/user/the report.txt', file: { name: 'the report.txt' } } },
      { data: { path: '/home/user/no.pdf', file: null } },
    ]);
    const reread = (await (
      await test.call('GET', ARTEMIS_API_PATHS.mainConversation, ada)
    ).json()) as Conversation;
    expect(reread).toBeDefined();
    expect(test.storage.size).toBe(1);
  });

  it('finds the links of an answer and of the messages it sent', () => {
    expect(
      sharedPathsOf([
        {
          type: 'text',
          text: '![a](sandbox:chart.png) ![a](sandbox:chart.png) [b](<sandbox:/tmp/a b.txt>) [c](sandbox:/x/a(1).txt) sandbox:/not-a-link',
          citations: null,
        },
        {
          type: 'tool_use',
          id: 'toolu_message',
          name: TOOL_NAMES.sendMessage,
          input: { text: '[d](sandbox:/tmp/d.txt)' },
          caller: { type: 'direct' },
        },
      ]),
    ).toEqual(['/home/user/chart.png', '/tmp/a b.txt', '/x/a(1).txt', '/tmp/d.txt']);
  });

  it('moves files to and from the drive', async () => {
    const test = computers();
    const ada = test.signedIn(ADA, false, ['drive.item:read', 'drive.item:write']);
    const budget = test.entities.add(ITEM_TYPE, 'drive', ADA.id, 'item-1', {
      name: 'budget.xlsx',
      contentType: 'application/octet-stream',
      size: 4,
    });
    test.entities.state.contents.set('item-1', {
      contentType: 'application/octet-stream',
      bytes: new Uint8Array([80, 75, 3, 4]),
    });
    test.dormice.filesOf(ADA.id).set('/home/user/out.csv', Buffer.from('a,b'));
    const { type, providerId, ownerId, id } = budget;
    script(
      test,
      call(TOOL_NAMES.readEntityFile, {
        ref: { type, providerId, ownerId, id },
        into: 'sandbox',
      }),
      call(TOOL_NAMES.createEntity, {
        type: ITEM_TYPE.id,
        providerId: 'drive',
        data: {},
        file: 'out.csv',
      }),
    );

    await test.send(ada, hello);

    const [, content] =
      [...test.dormice.filesOf(ADA.id)].find(([path]) =>
        /^\/home\/user\/attachments\/[\w-]+\/budget\.xlsx$/.test(path),
      ) ?? [];
    expect(content).toHaveLength(4);
    const created = test.entities.state.entities.at(-1);
    expect(created?.data).toMatchObject({ name: 'out.csv', size: 3 });
  });
});

describe('web search', () => {
  it('is run by Artemis with Exa when an administrator has only that', async () => {
    const test = createArtemisTest({ services: { mistral: true, exa: true, melious: true } });
    const administrator = test.signedIn(ADA, true);
    await test.call('PUT', `${ARTEMIS_API_PATHS.features}/webSearch`, administrator, {
      provider: 'exa',
    });
    script(
      test,
      call(TOOL_NAMES.webSearch, { query: 'Ada' }),
      call(TOOL_NAMES.webFetch, { url: 'https://example.org/ada' }),
    );

    await test.send(administrator, hello);

    expect(test.exa.requests.map(({ path }) => path)).toEqual(['/search', '/contents']);
    expect(resultsOf(test)).toContain('A pioneer.');
    expect(resultsOf(test)).toContain('Her life.');
  });

  it('is Claude’s own for a Claude model, its results given back as they came', async () => {
    const test = createArtemisTest({ services: { anthropic: true } });
    const ada = test.signedIn();
    test.melious.script.push({
      blocks: [
        { type: 'server_tool_use', id: 'srvtoolu_1', name: 'web_search', input: { query: 'Ada' } },
        {
          type: 'web_search_tool_result',
          tool_use_id: 'srvtoolu_1',
          content: [
            {
              type: 'web_search_result',
              url: 'https://example.org/ada',
              title: 'Ada',
              page_age: null,
              encrypted_content: 'sealed',
            },
          ],
        },
        { type: 'text', text: 'Found.' },
      ],
    });

    const { started, conversation } = await test.send(ada, hello);
    await test.send(
      ada,
      { kind: 'message', parentId: started.messageId, text: 'More.' },
      started.conversationId,
    );

    expect(answerOf(conversation).parts[0]).toMatchObject({
      type: 'tool-web_search',
      providerExecuted: true,
      output: { sources: [{ url: 'https://example.org/ada' }] },
    });
    const [first] = test.melious.requests;
    expect(first?.model).toBe('claude-opus-5-5');
    expect(first?.tools).toContainEqual(
      expect.objectContaining({ type: 'web_search_20250305', name: 'web_search' }),
    );
    expect(JSON.stringify(test.melious.requests.at(-1)?.messages)).toContain(
      '"encrypted_content":"sealed"',
    );
  });
});
