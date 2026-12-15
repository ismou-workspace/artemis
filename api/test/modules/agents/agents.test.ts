import {
  type Agent,
  ARTEMIS_API_PATHS,
  type ConversationFile,
  type ConversationSummary,
  MAX_AGENT_NAME_LENGTH,
  MAX_AGENTS,
  type SearchResults,
} from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import { type ArtemisTest, createArtemisTest, GRACE } from '../../support/artemis-test-app';

const planner = { name: 'Planner', color: 'blue', form: 'round' };

const agentPath = (agentId: string) => fillPath(ARTEMIS_API_PATHS.agent, { agentId });
const conversationPath = (conversationId: string) =>
  fillPath(ARTEMIS_API_PATHS.conversation, { conversationId });

async function createAgent(
  test: ArtemisTest,
  cookie: string,
  input: typeof planner & { instructions?: string } = planner,
): Promise<Agent> {
  const response = await test.call('POST', ARTEMIS_API_PATHS.agents, cookie, input);
  expect(response.status).toBe(200);
  return (await response.json()) as Agent;
}

async function listAgents(test: ArtemisTest, cookie: string): Promise<Agent[]> {
  return (await (await test.call('GET', ARTEMIS_API_PATHS.agents, cookie)).json()) as Agent[];
}

async function listConversations(
  test: ArtemisTest,
  cookie: string,
): Promise<ConversationSummary[]> {
  return (await (
    await test.call('GET', ARTEMIS_API_PATHS.conversations, cookie)
  ).json()) as ConversationSummary[];
}

async function search(test: ArtemisTest, cookie: string, q: string, kind?: string) {
  const params = new URLSearchParams({ q });
  if (kind) params.set('kind', kind);
  return (await (
    await test.call('GET', `${ARTEMIS_API_PATHS.search}?${params}`, cookie)
  ).json()) as SearchResults;
}

describe('agents', () => {
  it('are created with a name, a colour and a form, listed, and changed without their conversation', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();

    const first = await createAgent(test, ada, { ...planner, name: '  Planner  ' });
    expect(first).toEqual({
      id: expect.any(String),
      name: 'Planner',
      color: 'blue',
      form: 'round',
      instructions: '',
      conversationId: expect.any(String),
      running: false,
      unread: false,
      updatedAt: expect.any(String),
    });
    const second = await createAgent(test, ada, { name: 'Scout', color: 'red', form: 'star' });
    expect((await listAgents(test, ada)).map(({ id }) => id).sort()).toEqual(
      [first.id, second.id].sort(),
    );

    const renamed = await test.call('PATCH', agentPath(first.id), ada, {
      name: 'Pilot',
      color: 'green',
      form: 'cloud',
    });
    expect(await renamed.json()).toEqual({
      ...first,
      name: 'Pilot',
      color: 'green',
      form: 'cloud',
      updatedAt: expect.any(String),
    });
    expect(await listConversations(test, ada)).toEqual([]);
  });

  it('refuses a name too short or too long, an unknown colour or form, and pink', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const invalid = [
      { ...planner, name: '   ' },
      { ...planner, name: 'x'.repeat(MAX_AGENT_NAME_LENGTH + 1) },
      { ...planner, color: 'pink' },
      { ...planner, form: 'hexagon' },
    ];
    for (const input of invalid) {
      expect((await test.call('POST', ARTEMIS_API_PATHS.agents, ada, input)).status).toBe(400);
    }
    expect(await listAgents(test, ada)).toEqual([]);
  });

  it(`holds ${MAX_AGENTS} agents at most`, async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    for (let count = 0; count < MAX_AGENTS; count++) await createAgent(test, ada);

    const refused = await test.call('POST', ARTEMIS_API_PATHS.agents, ada, planner);
    expect(refused.status).toBe(400);
    expect(await refused.text()).toContain(`${MAX_AGENTS} agents at most`);
    expect(await listAgents(test, ada)).toHaveLength(MAX_AGENTS);
  });

  it("are the account's own: another account neither sees, changes nor deletes them", async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const grace = test.signedIn(GRACE);
    const agent = await createAgent(test, ada);

    expect(await listAgents(test, grace)).toEqual([]);
    const changed = await test.call('PATCH', agentPath(agent.id), grace, {
      name: 'Mine',
      color: 'red',
      form: 'star',
    });
    expect(changed.status).toBe(404);
    expect((await test.call('DELETE', agentPath(agent.id), grace)).status).toBe(404);
    expect(await listAgents(test, ada)).toEqual([agent]);
  });

  it('start their conversation with the first message, which is no Artemis conversation', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const agent = await createAgent(test, ada);
    const path = conversationPath(agent.conversationId);
    expect((await test.call('GET', path, ada)).status).toBe(404);

    const { conversation } = await test.send(
      ada,
      { kind: 'message', parentId: null, text: 'Plan my week.' },
      agent.conversationId,
    );
    expect(conversation).toMatchObject({ id: agent.conversationId, agentId: agent.id });
    expect(await listConversations(test, ada)).toEqual([]);
    expect(await listAgents(test, ada)).toEqual([
      expect.objectContaining({ id: agent.id, conversationId: agent.conversationId }),
    ]);
  });

  it("give the agent's instructions to each message of its conversation, sent again when changed", async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const agent = await createAgent(test, ada, {
      ...planner,
      instructions: 'Answer in short sentences.',
    });
    /** The system context written before the text of the last message of request `index`. */
    const contextOf = (index: number) => {
      const messages = (test.melious.requests[index]?.messages ?? []) as {
        content: { text?: string }[];
      }[];
      return String(messages.at(-1)?.content[0]?.text);
    };

    const { started } = await test.send(
      ada,
      { kind: 'message', parentId: null, text: 'Plan my week.' },
      agent.conversationId,
    );
    expect(contextOf(0)).toContain(
      '<agent name="Planner" color="blue" form="round" revision="1">\nAnswer in short sentences.\n</agent>',
    );
    // The instructions are the agent's own text: not part of the system prompt.
    expect(String(test.melious.requests[0]?.system)).not.toContain('Answer in short sentences.');

    const changed = await test.call('PATCH', agentPath(agent.id), ada, {
      ...planner,
      instructions: 'Answer in French.',
    });
    expect(await changed.json()).toMatchObject({ instructions: 'Answer in French.' });
    await test.send(
      ada,
      { kind: 'message', parentId: started.messageId, text: 'And now?' },
      agent.conversationId,
    );
    expect(contextOf(1)).toContain(
      '<agent name="Planner" color="blue" form="round" revision="2">\nAnswer in French.\n</agent>',
    );
  });

  it('leave a first message to an unknown conversation an Artemis conversation', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const { started } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'A quick question.',
    });

    expect(await listConversations(test, ada)).toEqual([
      expect.objectContaining({ id: started.conversationId, agentId: null }),
    ]);
  });

  it("refuse to start another account's agent's conversation, and start none", async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const grace = test.signedIn(GRACE);
    const agent = await createAgent(test, grace);

    const posted = await test.post(
      ada,
      { kind: 'message', parentId: null, text: 'Hello.' },
      agent.conversationId,
    );
    expect(posted.response.status).toBe(404);
    expect((await test.call('GET', conversationPath(agent.conversationId), grace)).status).toBe(
      404,
    );
    expect(await listAgents(test, grace)).toEqual([expect.objectContaining({ unread: false })]);
  });

  it("refuse to rename or delete an agent's conversation, and let an Artemis one be renamed and deleted", async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const agent = await createAgent(test, ada);
    await test.send(ada, { kind: 'message', parentId: null, text: 'Hello.' }, agent.conversationId);
    const agentChat = conversationPath(agent.conversationId);

    const renamed = await test.call('PATCH', agentChat, ada, { title: 'Renamed' });
    expect(renamed.status).toBe(400);
    expect(await renamed.text()).toContain('change the agent instead');
    expect((await test.call('DELETE', agentChat, ada)).status).toBe(400);
    expect((await test.call('GET', agentChat, ada)).status).toBe(200);

    const { started } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'A quick question.',
    });
    const quick = conversationPath(started.conversationId);
    expect((await test.call('PATCH', quick, ada, { title: 'Quick' })).status).toBe(200);
    expect((await test.call('DELETE', quick, ada)).status).toBe(204);
    expect((await test.call('GET', quick, ada)).status).toBe(404);
  });

  it('delete with their conversation, its messages and its files', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const agent = await createAgent(test, ada);
    const file = (await (
      await test.upload(ada, new File(['notes'], 'notes.txt', { type: 'text/plain' }))
    ).json()) as ConversationFile;
    await test.send(
      ada,
      { kind: 'message', parentId: null, text: 'Keep these.', fileIds: [file.id] },
      agent.conversationId,
    );
    expect(test.storage.size).toBe(1);

    expect((await test.call('DELETE', agentPath(agent.id), ada)).status).toBe(204);
    expect((await test.call('GET', conversationPath(agent.conversationId), ada)).status).toBe(404);
    expect(test.storage.size).toBe(0);
    expect(await listAgents(test, ada)).toEqual([]);
    expect((await search(test, ada, 'keep')).groups.map(({ total }) => total)).toEqual([0, 0, 0]);
  });

  it("stop the answer of an agent's conversation being deleted", async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const agent = await createAgent(test, ada);
    let release = () => {};
    const hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    test.melious.script.push({ blocks: [{ type: 'text', text: 'Partly.' }], hold });
    await test.start(
      ada,
      { kind: 'message', parentId: null, text: 'Keep writing.' },
      agent.conversationId,
    );

    expect((await test.call('DELETE', agentPath(agent.id), ada)).status).toBe(204);
    release();
    expect((await test.call('GET', conversationPath(agent.conversationId), ada)).status).toBe(404);
  });

  it('are found by their name, every word of the query in it, accents aside', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const elodie = await createAgent(test, ada, {
      name: 'Élodie Planner',
      color: 'cyan',
      form: 'blob',
    });
    await createAgent(test, ada, { name: 'Scout', color: 'red', form: 'star' });

    const found = await search(test, ada, 'elodie planner');
    expect(found.groups[0]).toEqual({
      kind: 'agents',
      total: 1,
      items: [expect.objectContaining({ id: elodie.id })],
    });
    expect(
      (await search(test, ada, 'scout', 'agents')).groups.find(({ kind }) => kind === 'agents'),
    ).toMatchObject({ total: 1, items: [expect.objectContaining({ name: 'Scout' })] });
    expect((await search(test, ada, 'planner pilot')).groups[0]).toEqual({
      kind: 'agents',
      total: 0,
      items: [],
    });
  });
});
