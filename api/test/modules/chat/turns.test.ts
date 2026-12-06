import {
  ARTEMIS_API_PATHS,
  type AssistantMessage,
  type Conversation,
  type PersonMessage,
  TOOL_NAMES,
  type TurnStarted,
} from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import { createArtemisTest, GRACE } from '../../support/artemis-test-app';

type RequestMessage = { role: string; content: Record<string, unknown>[] };

const messagesOf = (request: Record<string, unknown> | undefined) =>
  (request?.messages ?? []) as RequestMessage[];

const answerOf = (conversation: Conversation, index = conversation.messages.length - 1) =>
  conversation.messages[index] as AssistantMessage;

const personOf = (conversation: Conversation, index = 0) =>
  conversation.messages[index] as PersonMessage;

/** Waits until `condition` holds, or fails after a second. */
async function until(condition: () => boolean): Promise<void> {
  for (let tries = 0; !condition(); tries++) {
    if (tries > 100) throw new Error('Timed out.');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

describe('turns', () => {
  it('answers a first message, streams it, and names the conversation', async () => {
    const test = createArtemisTest();
    test.claude.script.push({
      blocks: [
        { type: 'thinking', thinking: 'They ask about Babbage.' },
        { type: 'text', text: 'Babbage designed it.' },
      ],
    });
    const ada = test.signedIn();

    const { events, conversation } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Who designed the Analytical Engine?',
    });

    expect(events).toContainEqual({ type: 'title', title: 'Analytical engines' });
    expect(events).toContainEqual({ type: 'delta', index: 1, text: 'Babbage designed it.' });
    expect(events.at(-1)).toEqual({ type: 'end', status: 'complete', error: null });
    expect(conversation.title).toBe('Analytical engines');
    expect(personOf(conversation).text).toBe('Who designed the Analytical Engine?');
    expect(answerOf(conversation)).toMatchObject({
      author: 'assistant',
      model: 'claude-opus-5-5',
      status: 'complete',
      parts: [
        { kind: 'thinking', text: 'They ask about Babbage.' },
        { kind: 'text', text: 'Babbage designed it.' },
      ],
    });

    const [request] = test.claude.requests;
    expect(request).toMatchObject({
      model: 'claude-opus-5-5',
      thinking: { type: 'adaptive', display: 'summarized' },
      cache_control: { type: 'ephemeral' },
    });
    expect(String(request?.system)).toContain('talking with Ada Lovelace');
    const tools = (request?.tools ?? []) as { name: string }[];
    expect(tools.map((tool) => tool.name)).toEqual(Object.values(TOOL_NAMES));
    const [first] = messagesOf(request);
    expect(first?.content[0]).toEqual({
      type: 'text',
      text: 'Who designed the Analytical Engine?',
    });
    expect(String(first?.content[1]?.text)).toMatch(/^<turn_context>/);
  });

  it('runs tools, and gives Claude every earlier step back as it was', async () => {
    const test = createArtemisTest({ services: { anthropic: true, exa: true } });
    test.claude.script.push(
      {
        blocks: [
          { type: 'thinking', thinking: 'Search first.' },
          {
            type: 'tool_use',
            id: 'toolu_1',
            name: TOOL_NAMES.webSearch,
            input: { query: 'Babbage' },
          },
        ],
        stopReason: 'tool_use',
      },
      { blocks: [{ type: 'text', text: 'Found it.' }] },
      { blocks: [{ type: 'text', text: 'You are welcome.' }] },
    );
    const ada = test.signedIn();

    const { started, conversation } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Look Babbage up.',
    });
    expect(answerOf(conversation).parts).toMatchObject([
      { kind: 'thinking' },
      {
        kind: 'tool',
        id: 'toolu_1',
        tool: TOOL_NAMES.webSearch,
        input: { query: 'Babbage' },
        status: 'done',
        result: { sources: [{ title: 'Charles Babbage', url: 'https://example.org/babbage' }] },
      },
      { kind: 'text', text: 'Found it.' },
    ]);
    // Each part keeps when it was written: a tool call, from its call to its result.
    for (const part of answerOf(conversation).parts) {
      expect(Date.parse(part.endedAt ?? '')).toBeGreaterThanOrEqual(
        Date.parse(part.startedAt ?? ''),
      );
    }
    expect(test.exa.searches[0]).toMatchObject({ query: 'Babbage', numResults: 5 });

    const afterTool = messagesOf(test.claude.requests[1]);
    expect(afterTool.map((message) => message.role)).toEqual(['user', 'assistant', 'user']);
    expect(afterTool[1]?.content[0]).toMatchObject({ type: 'thinking', signature: 'signature-0' });
    expect(afterTool[2]?.content[0]).toMatchObject({
      type: 'tool_result',
      tool_use_id: 'toolu_1',
    });

    await test.send(
      ada,
      { kind: 'message', parentId: answerOf(conversation).id, text: 'Thanks!' },
      started.conversationId,
    );
    const next = test.claude.requests[2];
    // The earlier requests, word for word, then Claude's last message and the new one.
    expect(messagesOf(next).slice(0, 3)).toEqual(afterTool);
    expect(messagesOf(next)[3]).toMatchObject({
      role: 'assistant',
      content: [{ type: 'text', text: 'Found it.' }],
    });
    expect(messagesOf(next)[4]?.content[0]).toEqual({ type: 'text', text: 'Thanks!' });
    expect(next?.system).toBe(test.claude.requests[0]?.system);
    expect(next?.tools).toEqual(test.claude.requests[0]?.tools);
  });

  it('tells Claude a tool that is not set up, and the answer goes on', async () => {
    const test = createArtemisTest();
    test.claude.script.push({
      blocks: [
        { type: 'tool_use', id: 'toolu_1', name: TOOL_NAMES.runCommand, input: { command: 'ls' } },
      ],
      stopReason: 'tool_use',
    });
    const { conversation } = await test.send(test.signedIn(), {
      kind: 'message',
      parentId: null,
      text: 'List the files.',
    });

    expect(answerOf(conversation).parts[0]).toMatchObject({ kind: 'tool', status: 'failed' });
    expect(messagesOf(test.claude.requests[1])[2]?.content[0]).toMatchObject({
      type: 'tool_result',
      is_error: true,
      content: expect.stringContaining('not set up'),
    });
  });

  it('checks tool inputs before running them', async () => {
    const test = createArtemisTest({ services: { anthropic: true, exa: true } });
    test.claude.script.push({
      blocks: [
        { type: 'tool_use', id: 'toolu_1', name: TOOL_NAMES.webSearch, input: { query: '' } },
      ],
      stopReason: 'tool_use',
    });
    await test.send(test.signedIn(), { kind: 'message', parentId: null, text: 'Search.' });

    expect(test.exa.searches).toEqual([]);
    expect(messagesOf(test.claude.requests[1])[2]?.content[0]).toMatchObject({
      is_error: true,
      content: expect.stringContaining('Invalid input'),
    });
  });

  it('writes an answer again beside the first, and shows either', async () => {
    const test = createArtemisTest();
    test.claude.script.push(
      { blocks: [{ type: 'text', text: 'First.' }] },
      { blocks: [{ type: 'text', text: 'Second.' }] },
    );
    const ada = test.signedIn();
    const { started, conversation } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Hello',
    });
    const first = answerOf(conversation);

    const again = await test.send(
      ada,
      { kind: 'retry', messageId: first.id, effort: 'low' },
      started.conversationId,
    );
    const second = answerOf(again.conversation);
    expect(second).toMatchObject({
      effort: 'low',
      effortLevel: 'low',
      parts: [{ kind: 'text', text: 'Second.' }],
    });
    expect(second.versionIds).toEqual([first.id, second.id]);
    // Written again, the answer is given the same conversation, without the first answer.
    expect(messagesOf(test.claude.requests[1])).toEqual(messagesOf(test.claude.requests[0]));

    const shown = await test.call(
      'PUT',
      fillPath(ARTEMIS_API_PATHS.branch, { conversationId: started.conversationId }),
      ada,
      { messageId: first.id },
    );
    expect(answerOf((await shown.json()) as Conversation).id).toBe(first.id);
  });

  it('edits a message: a new version, answered anew', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const { started, conversation } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Helo',
    });

    const edited = await test.send(
      ada,
      { kind: 'message', parentId: null, text: 'Hello' },
      started.conversationId,
    );

    expect(personOf(edited.conversation).text).toBe('Hello');
    expect(personOf(edited.conversation).versionIds).toEqual([
      personOf(conversation).id,
      personOf(edited.conversation).id,
    ]);
    expect(edited.conversation.messages).toHaveLength(2);
  });

  it('stops an answer, keeping what was written', async () => {
    const test = createArtemisTest();
    let release = () => {};
    test.claude.script.push({
      blocks: [
        { type: 'text', text: 'Partial' },
        { type: 'text', text: ' never written' },
      ],
      hold: new Promise<void>((resolve) => {
        release = resolve;
      }),
    });
    const ada = test.signedIn();
    const response = await test.call('POST', ARTEMIS_API_PATHS.conversations, ada, {
      kind: 'message',
      parentId: null,
      text: 'Write a lot.',
    });
    const { conversationId } = (await response.json()) as TurnStarted;
    const following = test.follow(ada, conversationId);
    await until(() => test.claude.requests.length === 1);
    await new Promise((resolve) => setTimeout(resolve, 50));

    const turn = fillPath(ARTEMIS_API_PATHS.turn, { conversationId });
    const second = await test.call(
      'POST',
      fillPath(ARTEMIS_API_PATHS.turns, { conversationId }),
      ada,
      {
        kind: 'message',
        parentId: null,
        text: 'Another',
      },
    );
    expect(second.status).toBe(409);
    expect((await test.call('DELETE', turn, ada)).status).toBe(204);
    release();

    expect((await following).at(-1)).toEqual({ type: 'end', status: 'stopped', error: null });
    const answer = answerOf(await test.conversation(ada, conversationId));
    expect(answer.status).toBe('stopped');
    expect(answer.parts).toMatchObject([
      { kind: 'text', text: 'Partial', startedAt: expect.any(String) },
    ]);
  });

  it('says why Claude refused to answer', async () => {
    const test = createArtemisTest();
    test.claude.refuses = true;
    const { events, conversation } = await test.send(test.signedIn(), {
      kind: 'message',
      parentId: null,
      text: 'Hello',
    });

    expect(events.at(-1)).toMatchObject({ type: 'end', status: 'failed' });
    expect(answerOf(conversation).error).toContain("refused Artemis's key");
  });

  it('needs Claude set up', async () => {
    const test = createArtemisTest({ services: {} });
    const response = await test.call('POST', ARTEMIS_API_PATHS.conversations, test.signedIn(), {
      kind: 'message',
      parentId: null,
      text: 'Hello',
    });
    expect(response.status).toBe(503);
  });

  it("keeps each account's conversations its own", async () => {
    const test = createArtemisTest();
    const { started } = await test.send(test.signedIn(), {
      kind: 'message',
      parentId: null,
      text: 'Hello',
    });
    const grace = test.signedIn(GRACE);
    const path = fillPath(ARTEMIS_API_PATHS.conversation, {
      conversationId: started.conversationId,
    });

    expect((await test.call('GET', path, grace)).status).toBe(404);
    expect(await (await test.call('GET', ARTEMIS_API_PATHS.conversations, grace)).json()).toEqual(
      [],
    );
    const retried = await test.call(
      'POST',
      fillPath(ARTEMIS_API_PATHS.turns, { conversationId: started.conversationId }),
      grace,
      { kind: 'message', parentId: null, text: 'Mine?' },
    );
    expect(retried.status).toBe(404);
  });
});
