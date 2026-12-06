import {
  ARTEMIS_API_PATHS,
  type AssistantMessage,
  type ConversationSummary,
  MEMORY_PROFILE_PATH,
  TEMPORARY_CONVERSATION_TTL_MS,
  TOOL_NAMES,
} from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import { createArtemisTest, GRACE, skillsOf } from '../../support/artemis-test-app';

/** The texts Claude is given with the latest message of the request at `index`. */
function latestTexts(test: ReturnType<typeof createArtemisTest>, index: number): string {
  const messages = (test.claude.requests[index]?.messages ?? []) as { content: unknown }[];
  const texts: string[] = [];
  JSON.stringify(messages.at(-1)?.content, (key, value) => {
    if (key === 'text' && typeof value === 'string') texts.push(value);
    return value;
  });
  return texts.join('\n');
}

const toolNames = (request: Record<string, unknown> | undefined) =>
  ((request?.tools ?? []) as { name: string }[]).map((tool) => tool.name);

describe('temporary conversations', () => {
  it('stay out of the list, and out of any project', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const { started, conversation } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Just between us.',
      temporary: 'personalized',
    });

    expect(conversation.temporary).toBe('personalized');
    const listed = (await (
      await test.call('GET', ARTEMIS_API_PATHS.conversations, ada)
    ).json()) as ConversationSummary[];
    expect(listed).toEqual([]);

    const project = (await (
      await test.call('POST', ARTEMIS_API_PATHS.projects, ada, {
        name: 'Garden',
        color: 'green',
        instructions: '',
      })
    ).json()) as { id: string };
    const moved = await test.call(
      'PATCH',
      fillPath(ARTEMIS_API_PATHS.conversation, { conversationId: started.conversationId }),
      ada,
      { projectId: project.id },
    );
    expect(moved.status).toBe(400);
    const both = await test.call('POST', ARTEMIS_API_PATHS.conversations, ada, {
      kind: 'message',
      parentId: null,
      text: 'Hi',
      temporary: 'personalized',
      projectId: project.id,
    });
    expect(both.status).toBe(400);
  });

  it('personalized, know the person, read their memory and never write it', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    test.claude.script.push(
      {
        blocks: [
          {
            type: 'tool_use',
            id: 'toolu_memory',
            name: TOOL_NAMES.memory,
            input: { command: 'create', path: '/memories/secret.md', file_text: 'A secret.' },
          },
        ],
        stopReason: 'tool_use',
      },
      { blocks: [{ type: 'text', text: 'I will forget it.' }] },
    );
    await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Remember my secret.',
      temporary: 'personalized',
    });

    const [first, second] = test.claude.requests;
    const system = String(first?.system);
    expect(system).toContain('talking with Ada Lovelace');
    expect(system).toContain('## Temporary chat');
    expect(toolNames(first)).toContain(TOOL_NAMES.memory);
    expect(latestTexts(test, 0)).toContain(`No memory profile yet: ${MEMORY_PROFILE_PATH}`);
    expect(JSON.stringify(second?.messages)).toContain(
      'This is a temporary chat: nothing of it is saved to memory.',
    );
    const memory = (await (
      await test.call('GET', ARTEMIS_API_PATHS.memoryFiles, ada)
    ).json()) as unknown[];
    expect(memory).toEqual([]);
  });

  it('not personalized, know nothing of the person', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    await test.call('PUT', ARTEMIS_API_PATHS.preferences, ada, {
      instructions: 'Call me Countess.',
      memory: true,
      effort: 'medium',
    });
    await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Who am I?',
      temporary: 'unpersonalized',
    });

    const [request] = test.claude.requests;
    const system = String(request?.system);
    expect(system).not.toContain('Ada Lovelace');
    expect(system).not.toContain('Countess');
    expect(system).toContain('You are talking with the person.');
    expect(system).toContain('Do not guess who they are.');
    expect(toolNames(request)).not.toContain(TOOL_NAMES.memory);
    expect(latestTexts(test, 0)).toContain('Memory: off');
    // Anthropic's skills only.
    expect(skillsOf(request)).toHaveLength(4);
  });

  it('go an hour after no page showed them, unless an answer is being written', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const { started, conversation } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Hi',
      temporary: 'unpersonalized',
    });
    const { conversationId } = started;
    const path = fillPath(ARTEMIS_API_PATHS.conversation, { conversationId });
    const keepAlive = (cookie: string) =>
      test.call('POST', fillPath(ARTEMIS_API_PATHS.keepAlive, { conversationId }), cookie);

    expect((await keepAlive(ada)).status).toBe(204);
    expect((await keepAlive(test.signedIn(GRACE))).status).toBe(404);

    await test.sweepTemporary(Date.now() + TEMPORARY_CONVERSATION_TTL_MS - 60_000);
    expect((await test.call('GET', path, ada)).status).toBe(200);

    // An answer being written keeps it.
    let release = () => {};
    test.claude.script.push({
      blocks: [{ type: 'text', text: 'Thinking…' }],
      hold: new Promise<void>((resolve) => {
        release = resolve;
      }),
    });
    await test.call('POST', fillPath(ARTEMIS_API_PATHS.turns, { conversationId }), ada, {
      kind: 'message',
      parentId: (conversation.messages.at(-1) as AssistantMessage).id,
      text: 'Still there?',
    });
    await test.sweepTemporary(Date.now() + TEMPORARY_CONVERSATION_TTL_MS + 60_000);
    expect((await test.call('GET', path, ada)).status).toBe(200);
    release();
    await test.follow(ada, conversationId);

    await test.sweepTemporary(Date.now() + TEMPORARY_CONVERSATION_TTL_MS + 60_000);
    expect((await test.call('GET', path, ada)).status).toBe(404);
  });

  it('are the only ones kept alive', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const { started } = await test.send(ada, { kind: 'message', parentId: null, text: 'Hi' });
    const response = await test.call(
      'POST',
      fillPath(ARTEMIS_API_PATHS.keepAlive, { conversationId: started.conversationId }),
      ada,
    );
    expect(response.status).toBe(400);
    expect(
      ((await (await test.call('GET', ARTEMIS_API_PATHS.conversations, ada)).json()) as unknown[])
        .length,
    ).toBe(1);
  });
});
