import {
  type Agent,
  ARTEMIS_API_PATHS,
  type ConversationFile,
  type ConversationSummary,
  DEFAULT_EFFORT,
  type MemoryFile,
  type Preferences,
} from '@ismou-workspace/artemis-contracts';
import {
  APP_PROTOCOL_PATHS,
  SECURITY_EVENT_CONTENT_TYPE,
  SECURITY_EVENTS,
} from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import { ADA, createArtemisTest, GRACE, PUBLIC_URL } from './support/artemis-test-app';

describe('account deletion', () => {
  it("drops the deleted account's conversations, their files, its memory, preferences and skills", async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const grace = test.signedIn(GRACE);
    const file = (await (
      await test.upload(ada, new File(['notes'], 'notes.txt', { type: 'text/plain' }))
    ).json()) as ConversationFile;
    test.melious.script.push(
      {
        blocks: [
          {
            type: 'tool_use',
            id: 'toolu_memory',
            name: 'memory',
            input: { command: 'create', path: '/memories/ada.md', file_text: 'Likes engines.' },
          },
        ],
        stopReason: 'tool_use',
      },
      { blocks: [{ type: 'text', text: 'Noted.' }] },
    );
    await test.send(ada, { kind: 'message', parentId: null, text: 'Hello', fileIds: [file.id] });
    const agent = (await (
      await test.call('POST', ARTEMIS_API_PATHS.agents, ada, {
        name: 'Engineer',
        color: 'violet',
        form: 'star',
      })
    ).json()) as Agent;
    const { started: agentChat } = await test.send(
      ada,
      { kind: 'message', parentId: null, text: 'Between us' },
      agent.conversationId,
    );
    await test.upload(ada, new File(['draft'], 'draft.txt', { type: 'text/plain' }));
    const skill = new FormData();
    skill.set(
      'file',
      new File(['---\nname: engines\ndescription: Draws engines.\n---\n'], 'SKILL.md'),
    );
    await test.app.request(ARTEMIS_API_PATHS.skills, {
      method: 'POST',
      headers: { cookie: ada, origin: PUBLIC_URL },
      body: skill,
    });
    expect(await (await test.call('GET', ARTEMIS_API_PATHS.skills, ada)).json()).toHaveLength(1);
    await test.call('PUT', ARTEMIS_API_PATHS.preferences, ada, {
      instructions: 'Be brief.',
      memory: false,
      effort: 'low',
    });
    const { started: graces } = await test.send(grace, {
      kind: 'message',
      parentId: null,
      text: 'Hello',
    });
    expect(test.storage.size).toBe(2);
    expect(JSON.stringify(test.melious.requests[0]?.messages)).toContain('notes');

    const notice = async () =>
      test.app.request(APP_PROTOCOL_PATHS.events, {
        method: 'POST',
        headers: { 'content-type': SECURITY_EVENT_CONTENT_TYPE },
        body: await test.core.securityEvent(SECURITY_EVENTS.accountDeleted, ADA.id),
      });
    // The core may announce it twice.
    expect((await notice()).status).toBe(202);
    expect((await notice()).status).toBe(202);

    expect(test.storage.size).toBe(0);
    expect((await test.call('GET', ARTEMIS_API_PATHS.conversations, ada)).status).toBe(401);
    const adaAgain = test.signedIn();
    expect(
      await (await test.call('GET', ARTEMIS_API_PATHS.conversations, adaAgain)).json(),
    ).toEqual([]);
    expect(
      (await (
        await test.call('GET', ARTEMIS_API_PATHS.memoryFiles, adaAgain)
      ).json()) as MemoryFile[],
    ).toEqual([]);
    expect(
      (await (
        await test.call('GET', ARTEMIS_API_PATHS.preferences, adaAgain)
      ).json()) as Preferences,
    ).toMatchObject({ instructions: '', effort: DEFAULT_EFFORT });
    expect(await (await test.call('GET', ARTEMIS_API_PATHS.skills, adaAgain)).json()).toEqual([]);
    expect(await (await test.call('GET', ARTEMIS_API_PATHS.agents, adaAgain)).json()).toEqual([]);
    const conversationPath = `${ARTEMIS_API_PATHS.conversations}/${agentChat.conversationId}`;
    expect((await test.call('GET', conversationPath, adaAgain)).status).toBe(404);
    const gracesList = (await (
      await test.call('GET', ARTEMIS_API_PATHS.conversations, grace)
    ).json()) as ConversationSummary[];
    expect(gracesList.map(({ id }) => id)).toEqual([graces.conversationId]);
  });
});
