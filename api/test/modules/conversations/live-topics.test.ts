import { ARTEMIS_API_PATHS, ARTEMIS_TOPICS } from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import { ADA, createArtemisTest } from '../../support/artemis-test-app';

const conversationsChanged = {
  kind: 'topic',
  accountId: ADA.id,
  topic: ARTEMIS_TOPICS.conversations,
};

const conversationPath = (conversationId: string) =>
  fillPath(ARTEMIS_API_PATHS.conversation, { conversationId });

describe('live topics', () => {
  it('tell the account’s clients each change of its conversations', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();

    const { started } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Hello.',
    });
    expect(await test.core.changes()).toContainEqual(conversationsChanged);

    const path = conversationPath(started.conversationId);
    await test.core.clearChanges();
    expect((await test.call('PATCH', path, ada, { title: 'Greetings' })).ok).toBe(true);
    expect(await test.core.changes()).toEqual([conversationsChanged]);

    await test.core.clearChanges();
    expect((await test.call('DELETE', path, ada)).ok).toBe(true);
    expect(await test.core.changes()).toEqual([conversationsChanged]);
  });

  it('tell the account’s clients when the main conversation is created, not when it is read again', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();

    expect((await test.call('GET', ARTEMIS_API_PATHS.mainConversation, ada)).ok).toBe(true);
    expect(await test.core.changes()).toEqual([conversationsChanged]);

    await test.core.clearChanges();
    expect((await test.call('GET', ARTEMIS_API_PATHS.mainConversation, ada)).ok).toBe(true);
    expect(await test.core.changes()).toEqual([]);
  });

  it('tell the account’s clients when every conversation is deleted', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    await test.send(ada, { kind: 'message', parentId: null, text: 'Hello.' });

    await test.core.clearChanges();
    expect((await test.call('DELETE', ARTEMIS_API_PATHS.conversations, ada)).status).toBe(204);
    expect(await test.core.changes()).toEqual([conversationsChanged]);
  });
});
