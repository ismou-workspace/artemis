import {
  ARTEMIS_API_PATHS,
  type Conversation,
  type ConversationSummary,
} from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import { createArtemisTest, GRACE } from '../../support/artemis-test-app';

const mainOf = async (test: ReturnType<typeof createArtemisTest>, cookie: string) =>
  (await (
    await test.call('GET', ARTEMIS_API_PATHS.mainConversation, cookie)
  ).json()) as Conversation;

const listOf = async (test: ReturnType<typeof createArtemisTest>, cookie: string) =>
  (await (
    await test.call('GET', ARTEMIS_API_PATHS.conversations, cookie)
  ).json()) as ConversationSummary[];

describe('the main conversation', () => {
  it('is created empty the first time it is read, then always the same one', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();

    const first = await mainOf(test, ada);
    expect(first).toMatchObject({ isMain: true, title: null, messages: [] });
    expect((await mainOf(test, ada)).id).toBe(first.id);
    expect(await listOf(test, ada)).toEqual([
      expect.objectContaining({ id: first.id, isMain: true }),
    ]);
  });

  it('is created once when it is read at the same time', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();

    const reads = await Promise.all([1, 2, 3].map(() => mainOf(test, ada)));
    expect(new Set(reads.map(({ id }) => id)).size).toBe(1);
    expect(await listOf(test, ada)).toHaveLength(1);
  });

  it('takes the messages sent to it, and is the account’s alone', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const main = await mainOf(test, ada);

    const { started } = await test.send(
      ada,
      { kind: 'message', parentId: null, text: 'Hello.' },
      main.id,
    );
    expect(started.conversationId).toBe(main.id);
    expect((await mainOf(test, ada)).messages).toHaveLength(2);

    const grace = test.signedIn(GRACE);
    const refused = await test.post(
      grace,
      { kind: 'message', parentId: null, text: 'Mine?' },
      main.id,
    );
    expect(refused.response.status).toBe(404);
  });

  it('starts a side conversation under the id a first message names, never the main one', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const main = await mainOf(test, ada);

    const { started } = await test.send(ada, { kind: 'message', parentId: null, text: 'Side.' });
    expect(started.conversationId).not.toBe(main.id);
    expect(await listOf(test, ada)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: started.conversationId, isMain: false }),
        expect.objectContaining({ id: main.id, isMain: true }),
      ]),
    );
  });

  it('is deleted with every other conversation, and created empty again when read', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const main = await mainOf(test, ada);
    await test.send(ada, { kind: 'message', parentId: null, text: 'Side.' });
    await test.send(ada, { kind: 'message', parentId: null, text: 'Hi.' }, main.id);

    expect((await test.call('DELETE', ARTEMIS_API_PATHS.conversations, ada)).status).toBe(204);
    expect(await listOf(test, ada)).toEqual([]);
    expect(
      (
        await test.call(
          'GET',
          fillPath(ARTEMIS_API_PATHS.conversation, { conversationId: main.id }),
          ada,
        )
      ).status,
    ).toBe(404);

    const again = await mainOf(test, ada);
    expect(again).toMatchObject({ isMain: true, messages: [] });
    expect(again.id).not.toBe(main.id);
  });

  it('needs the Melious key to be created, which the page is told', async () => {
    const test = createArtemisTest({ services: { melious: false } });
    const ada = test.signedIn();

    expect((await test.call('GET', ARTEMIS_API_PATHS.mainConversation, ada)).status).toBe(503);
  });

  it('is renamed like any other conversation', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const main = await mainOf(test, ada);

    const renamed = await test.call(
      'PATCH',
      fillPath(ARTEMIS_API_PATHS.conversation, { conversationId: main.id }),
      ada,
      { title: 'Everything' },
    );
    expect(renamed.status).toBe(200);
    expect(await renamed.json()).toMatchObject({ id: main.id, title: 'Everything', isMain: true });
  });
});
