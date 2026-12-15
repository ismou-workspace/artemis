import { type Agent, ARTEMIS_API_PATHS, ARTEMIS_TOPICS } from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import { ADA, createArtemisTest } from '../../support/artemis-test-app';

const conversationsChanged = {
  kind: 'topic',
  accountId: ADA.id,
  topic: ARTEMIS_TOPICS.conversations,
};
const agentsChanged = { kind: 'topic', accountId: ADA.id, topic: ARTEMIS_TOPICS.agents };

const conversationPath = (conversationId: string) =>
  fillPath(ARTEMIS_API_PATHS.conversation, { conversationId });
const agentPath = (agentId: string) => fillPath(ARTEMIS_API_PATHS.agent, { agentId });

describe('live topics', () => {
  it('tell the account’s clients each change of its Artemis conversations', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();

    const { started } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Hello.',
    });
    expect(await test.core.changes()).toContainEqual(conversationsChanged);
    expect(await test.core.changes()).not.toContainEqual(agentsChanged);

    const path = conversationPath(started.conversationId);
    await test.core.clearChanges();
    expect((await test.call('PATCH', path, ada, { title: 'Greetings' })).ok).toBe(true);
    expect(await test.core.changes()).toEqual([conversationsChanged]);

    await test.core.clearChanges();
    expect((await test.call('DELETE', path, ada)).ok).toBe(true);
    expect(await test.core.changes()).toEqual([conversationsChanged]);
  });

  it('tell the account’s clients each change of an agent’s conversation, as its agent’s too', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const agent = (await (
      await test.call('POST', ARTEMIS_API_PATHS.agents, ada, {
        name: 'Planner',
        color: 'blue',
        form: 'round',
      })
    ).json()) as Agent;

    await test.core.clearChanges();
    await test.send(ada, { kind: 'message', parentId: null, text: 'Hello.' }, agent.conversationId);
    expect(await test.core.changes()).toEqual(
      expect.arrayContaining([conversationsChanged, agentsChanged]),
    );
  });

  it('tell the account’s clients each change of its agents', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();

    const created = await test.call('POST', ARTEMIS_API_PATHS.agents, ada, {
      name: 'Planner',
      color: 'blue',
      form: 'round',
    });
    const agent = (await created.json()) as Agent;
    expect(await test.core.changes()).toEqual([agentsChanged]);

    await test.core.clearChanges();
    const renamed = await test.call('PATCH', agentPath(agent.id), ada, {
      name: 'Scout',
      color: 'red',
      form: 'star',
    });
    expect(renamed.ok).toBe(true);
    expect(await test.core.changes()).toEqual([agentsChanged]);

    await test.core.clearChanges();
    expect((await test.call('DELETE', agentPath(agent.id), ada)).status).toBe(204);
    expect(await test.core.changes()).toEqual([agentsChanged]);
  });
});
