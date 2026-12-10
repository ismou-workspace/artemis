import { randomUUID } from 'node:crypto';
import {
  ARTEMIS_API_PATHS,
  type Conversation,
  type ConversationSummary,
  DEFAULT_EFFORT,
  partTiming,
  TOOL_NAMES,
  VISUAL_LANGUAGES,
} from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import {
  createArtemisTest,
  GRACE,
  type ScriptedBlock,
} from '../../support/artemis-test-app';
import { answerOf, metadataOf, personOf, textOf } from '../../support/ui-messages';

type RequestMessage = { role: string; content: Record<string, unknown>[] };

const messagesOf = (request: Record<string, unknown> | undefined) =>
  (request?.messages ?? []) as RequestMessage[];

/** Waits until `condition` holds, or fails after a second. */
async function until(condition: () => boolean | Promise<boolean>): Promise<void> {
  for (let tries = 0; !(await condition()); tries++) {
    if (tries > 100) throw new Error('Timed out.');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

/** A few milliseconds: what is done after is done later. */
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

const BABBAGE = { title: 'Charles Babbage', url: 'https://example.org/babbage' };

/** A Melious-hosted web search for Babbage. */
const searched: ScriptedBlock[] = [
  {
    type: 'tool_use',
    id: 'toolu_search',
    name: TOOL_NAMES.webSearch,
    input: { query: 'Babbage' },
  },
];

describe('turns', () => {
  it('answers a first message with GLM 5.3 Flash, streams it, and names the conversation', async () => {
    const test = createArtemisTest();
    test.melious.script.push({
      blocks: [
        { type: 'thinking', thinking: 'They ask about Babbage.' },
        { type: 'text', text: 'Babbage designed it.' },
      ],
    });

    const ada = test.signedIn();

    const { started, chunks, conversation } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Who designed the Analytical Engine?',
    });

    // The answer's id and place first, then its parts as they are written, then how it ended.
    expect(chunks[0]).toMatchObject({
      type: 'start',
      messageId: started.messageId,
      messageMetadata: { parentId: personOf(conversation).id, status: 'running' },
    });
    expect(chunks).toContainEqual({
      type: 'data-title',
      data: { title: 'Analytical engines' },
      transient: true,
    });
    expect(chunks).toContainEqual(
      expect.objectContaining({ type: 'text-delta', delta: 'Babbage designed it.' }),
    );
    expect(chunks.at(-1)).toMatchObject({
      type: 'finish',
      messageMetadata: { status: 'complete', error: null },
    });
    expect(conversation.title).toBe('Analytical engines');
    expect(personOf(conversation)).toMatchObject({
      role: 'user',
      parts: [{ type: 'text', text: 'Who designed the Analytical Engine?' }],
    });
    expect(answerOf(conversation)).toMatchObject({
      id: started.messageId,
      role: 'assistant',
      metadata: { model: 'glm-5.3-flash', effort: DEFAULT_EFFORT, status: 'complete' },
      parts: [
        { type: 'reasoning', text: 'They ask about Babbage.', state: 'done' },
        { type: 'text', text: 'Babbage designed it.', state: 'done' },
      ],
    });

    const [request] = test.melious.requests;
    expect(request).toMatchObject({
      model: 'glm-5.3-flash',
      thinking: { type: 'adaptive' },
      output_config: { effort: DEFAULT_EFFORT },
    });
    expect(request).not.toHaveProperty('container');
    const system = String(request?.system);
    expect(system).toContain('talking with Ada Lovelace');
    // It teaches every visual the web client draws, by its fence.
    for (const language of Object.values(VISUAL_LANGUAGES)) {
      expect(system).toContain(`\`\`\`${language}\n`);
    }
    const tools = (request?.tools ?? []) as { name: string; type?: string }[];
    expect(tools.map(({ type, name }) => type ?? name)).toEqual([
      TOOL_NAMES.webSearch,
      TOOL_NAMES.webFetch,
      TOOL_NAMES.codeExecution,
      TOOL_NAMES.memory,
      TOOL_NAMES.saveToProject,
      TOOL_NAMES.findEntities,
      TOOL_NAMES.readEntity,
      TOOL_NAMES.readEntityFile,
      TOOL_NAMES.describeEntityType,
      TOOL_NAMES.createEntity,
      TOOL_NAMES.updateEntity,
      TOOL_NAMES.deleteEntity,
      TOOL_NAMES.pageAction,
    ]);
    const [first] = messagesOf(request);
    expect(first?.content[0]).toEqual({
      type: 'text',
      text: 'Who designed the Analytical Engine?',
    });
    expect(String(first?.content[1]?.text)).toMatch(/^<turn_context>/);
  });

  it('migrates existing conversations off Anthropic server tools before continuing them', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const { conversation } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Start a conversation.',
    });
    const legacyTools = [
      { type: 'web_search_20250305', name: TOOL_NAMES.webSearch },
      { type: 'web_fetch_20250910', name: TOOL_NAMES.webFetch },
      { type: 'code_execution_20250825', name: TOOL_NAMES.codeExecution },
      { type: 'memory_20250818', name: TOOL_NAMES.memory },
    ];
    const legacyPrompt =
      "Old Melious prompt.\n\n## Ada's instructions\n\n<instructions>\nUse short answers.\n</instructions>";
    test.database.run(sql`
      UPDATE conversations
      SET tools = ${JSON.stringify(legacyTools)}, system_prompt = ${legacyPrompt}
      WHERE id = ${conversation.id}
    `);

    await test.send(
      ada,
      { kind: 'message', parentId: answerOf(conversation).id, text: 'Continue.' },
      conversation.id,
    );

    const request = test.melious.requests[1];
    expect(request?.tools).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: TOOL_NAMES.webSearch }),
        expect.objectContaining({ name: TOOL_NAMES.memory }),
      ]),
    );
    expect(JSON.stringify(request?.tools)).not.toContain('web_search_20250305');
    expect(request?.system).not.toContain('Old Melious prompt');
    expect(request?.system).toContain('Use short answers.');
  });

  it('tells how long the prompt of its latest request was, cached or not', async () => {
    const test = createArtemisTest();
    test.melious.script.push({
      blocks: [{ type: 'text', text: 'Still here.' }],
      usage: {
        input_tokens: 2000,
        cache_read_input_tokens: 110_000,
        cache_creation_input_tokens: 500,
      },
    });

    const { conversation } = await test.send(test.signedIn(), {
      kind: 'message',
      parentId: null,
      text: 'And now?',
    });

    expect(metadataOf(answerOf(conversation)).promptTokens).toBe(112_500);
  });

  it('searches the web with Melious, showing its result and citations', async () => {
    const test = createArtemisTest();
    test.melious.script.push(
      { blocks: searched, stopReason: 'tool_use' },
      { blocks: [{ type: 'text', text: 'Babbage designed it.', citations: [BABBAGE] }] },
    );
    const ada = test.signedIn();

    const { started, conversation } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Look Babbage up.',
    });

    expect(answerOf(conversation).parts).toMatchObject([
      {
        type: `tool-${TOOL_NAMES.webSearch}`,
        toolCallId: 'toolu_search',
        providerExecuted: false,
        input: { query: 'Babbage' },
        state: 'output-available',
        output: { sources: [BABBAGE], error: null },
      },
      { type: 'text', text: 'Babbage designed it.' },
      { type: 'source-url', sourceId: BABBAGE.url, url: BABBAGE.url, title: BABBAGE.title },
    ]);
    // A hosted tool call lasts from its call to its result.
    for (const part of answerOf(conversation).parts.slice(0, 2)) {
      const { startedAt, endedAt } = partTiming(part);
      expect(Date.parse(endedAt ?? '')).toBeGreaterThanOrEqual(Date.parse(startedAt ?? ''));
    }

    await test.send(
      ada,
      { kind: 'message', parentId: answerOf(conversation).id, text: 'Thanks!' },
      started.conversationId,
    );
    // The hosted tool call and its result are given back on the next request.
    const [, call, result] = messagesOf(test.melious.requests[2]);
    expect(result?.role).toBe('user');
    expect(result?.content).toMatchObject([
      { type: 'tool_result', tool_use_id: 'toolu_search' },
    ]);
    expect(call?.content.map((block) => block.type)).toEqual(['tool_use']);
    const answer = messagesOf(test.melious.requests[2])[3];
    expect(answer?.content[0]?.citations).toMatchObject([
      { type: 'web_search_result_location', url: BABBAGE.url },
    ]);
  });

  it('says what Melious’s hosted tool failed with', async () => {
    const test = createArtemisTest();
    test.melious.toolError = 'too many requests';
    test.melious.script.push({
      blocks: [
        {
          type: 'tool_use',
          id: 'toolu_failed',
          name: TOOL_NAMES.webSearch,
          input: { query: 'Babbage' },
        },
        { type: 'text', text: 'The search failed.' },
      ],
      stopReason: 'tool_use',
    });

    const { conversation } = await test.send(test.signedIn(), {
      kind: 'message',
      parentId: null,
      text: 'Search.',
    });

    expect(test.melious.toolExecutions).toContainEqual({
      slug: 'web-search',
      parameters: { query: 'Babbage' },
    });
    expect(answerOf(conversation).parts[0]).toMatchObject({
      type: `tool-${TOOL_NAMES.webSearch}`,
      state: 'output-error',
    });
  });

  it('runs code through Melious’s hosted execution tool', async () => {
    const test = createArtemisTest();
    test.melious.script.push({
      blocks: [
        {
          type: 'tool_use',
          id: 'toolu_code',
          name: TOOL_NAMES.codeExecution,
          input: { code: 'print(1 + 1)' },
        },
      ],
      stopReason: 'tool_use',
    });
    const ada = test.signedIn();

    const { started, conversation } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Calculate 1 + 1.',
    });

    const [tool] = answerOf(conversation).parts;
    expect(tool).toMatchObject({
      type: `tool-${TOOL_NAMES.codeExecution}`,
      input: { code: 'print(1 + 1)' },
      state: 'output-available',
      output: {
        output: JSON.stringify({ stdout: 'Written.', stderr: '', return_code: 0 }, null, 2),
      },
    });
    expect(test.melious.toolExecutions).toContainEqual({
      slug: 'code-execution',
      parameters: { code: 'print(1 + 1)' },
    });
    expect((await test.call(
      'DELETE',
      fillPath(ARTEMIS_API_PATHS.conversation, { conversationId: started.conversationId }),
      ada,
    )).status).toBe(204);
  });

  it('continues a response after a hosted tool call', async () => {
    const test = createArtemisTest();
    test.melious.script.push(
      { blocks: [searched[0] as ScriptedBlock], stopReason: 'tool_use' },
      {
        blocks: [
          { type: 'text', text: 'Found him.', citations: [BABBAGE] },
        ],
      },
    );

    const { chunks, conversation } = await test.send(test.signedIn(), {
      kind: 'message',
      parentId: null,
      text: 'Look Babbage up.',
    });

    // Its call gets its result before the next request.
    expect(chunks).toContainEqual(
      expect.objectContaining({ type: 'tool-output-available', toolCallId: 'toolu_search' }),
    );
    expect(test.melious.requests).toHaveLength(2);
    const after = messagesOf(test.melious.requests[1]);
    expect(after.map((message) => message.role)).toEqual(['user', 'assistant', 'user']);
    expect(after[1]?.content).toMatchObject([{ type: 'tool_use', id: 'toolu_search' }]);
    expect(after[2]?.content).toMatchObject([
      { type: 'tool_result', tool_use_id: 'toolu_search' },
    ]);
    expect(answerOf(conversation)).toMatchObject({
      metadata: { status: 'complete' },
      parts: [
        { state: 'output-available', output: { sources: [BABBAGE], error: null } },
        { type: 'text', text: 'Found him.' },
        { type: 'source-url', url: BABBAGE.url },
      ],
    });
  });

  it("runs Artemis's tools, checking their input, and gives Melious every step back", async () => {
    const test = createArtemisTest();
    test.melious.script.push(
      {
        blocks: [
          { type: 'thinking', thinking: 'Save it.' },
          { type: 'tool_use', id: 'toolu_1', name: TOOL_NAMES.saveToProject, input: {} },
          { type: 'tool_use', id: 'toolu_2', name: 'unknown_tool', input: {} },
        ],
        stopReason: 'tool_use',
      },
      { blocks: [{ type: 'text', text: 'I could not.' }] },
    );

    const { conversation } = await test.send(test.signedIn(), {
      kind: 'message',
      parentId: null,
      text: 'Save it.',
    });

    expect(answerOf(conversation).parts).toMatchObject([
      { type: 'reasoning' },
      { type: `tool-${TOOL_NAMES.saveToProject}`, toolCallId: 'toolu_1', providerExecuted: false },
      { type: 'tool-unknown_tool', toolCallId: 'toolu_2' },
      { type: 'text', text: 'I could not.' },
    ]);
    for (const part of answerOf(conversation).parts.slice(1, 3)) {
      expect(part).toMatchObject({ state: expect.stringMatching(/^output-/) });
    }
    const after = messagesOf(test.melious.requests[1]);
    expect(after.map((message) => message.role)).toEqual(['user', 'assistant', 'user']);
    expect(after[1]?.content[0]).toMatchObject({ type: 'thinking', signature: 'signature-0' });
    expect(after[2]?.content).toMatchObject([
      { tool_use_id: 'toolu_1', is_error: true, content: expect.stringContaining('Invalid input') },
      { tool_use_id: 'toolu_2', is_error: true, content: 'There is no tool named unknown_tool.' },
    ]);
  });

  it('writes an answer again beside the first, and shows either', async () => {
    const test = createArtemisTest();
    test.melious.script.push(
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
      { kind: 'retry', messageId: first.id, effort: 'max' },
      started.conversationId,
    );
    const second = answerOf(again.conversation);
    expect(second).toMatchObject({
      metadata: { effort: 'max', versionIds: [first.id, second.id] },
      parts: [{ type: 'text', text: 'Second.' }],
    });
    expect(test.melious.requests[1]?.output_config).toEqual({ effort: 'max' });
    // Written again, the answer is given the same conversation, without the first answer.
    expect(messagesOf(test.melious.requests[1])).toEqual(messagesOf(test.melious.requests[0]));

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

    expect(textOf(personOf(edited.conversation))).toBe('Hello');
    expect(metadataOf(personOf(edited.conversation)).versionIds).toEqual([
      personOf(conversation).id,
      personOf(edited.conversation).id,
    ]);
    expect(edited.conversation.messages).toHaveLength(2);
  });

  it('stops an answer, keeping what was written', async () => {
    const test = createArtemisTest();
    let release = () => {};
    test.melious.script.push({
      blocks: [
        { type: 'text', text: 'Partial' },
        { type: 'text', text: ' never written' },
      ],
      hold: new Promise<void>((resolve) => {
        release = resolve;
      }),
    });
    const ada = test.signedIn();
    const { conversationId } = await test.start(ada, {
      kind: 'message',
      parentId: null,
      text: 'Write a lot.',
    });
    const following = test.follow(ada, conversationId);
    await until(() => test.melious.requests.length === 1);
    await new Promise((resolve) => setTimeout(resolve, 50));

    const turn = fillPath(ARTEMIS_API_PATHS.turn, { conversationId });
    const second = await test.post(
      ada,
      { kind: 'message', parentId: null, text: 'Another' },
      conversationId,
    );
    expect(second.response.status).toBe(409);
    expect((await test.call('DELETE', turn, ada)).status).toBe(204);
    release();

    expect((await following).at(-1)).toMatchObject({
      type: 'finish',
      messageMetadata: { status: 'stopped', error: null },
    });
    const answer = answerOf(await test.conversation(ada, conversationId));
    expect(metadataOf(answer).status).toBe('stopped');
    expect(answer.parts).toMatchObject([{ type: 'text', text: 'Partial', state: 'done' }]);
    const [partial] = answer.parts;
    expect(partial && partTiming(partial).startedAt).toEqual(expect.any(String));
  });

  it('keeps what was written of an answer cut short', async () => {
    const test = createArtemisTest();
    test.melious.script.push({
      blocks: [{ type: 'text', text: 'A long story' }],
      stopReason: 'max_tokens',
    });

    const { conversation } = await test.send(test.signedIn(), {
      kind: 'message',
      parentId: null,
      text: 'Tell me everything.',
    });

    expect(answerOf(conversation)).toMatchObject({
      metadata: { status: 'failed', error: 'The answer grew too long and was cut.' },
      parts: [{ type: 'text', text: 'A long story' }],
    });
  });

  it('says why Melious did not answer', async () => {
    const test = createArtemisTest();
    test.melious.script.push({ blocks: [], stopReason: 'refusal' });
    const ada = test.signedIn();
    const declined = await test.send(ada, { kind: 'message', parentId: null, text: 'Hello' });
    expect(metadataOf(answerOf(declined.conversation)).error).toBe(
      'Melious declined to answer this.',
    );

    test.melious.refuses = true;
    const { chunks, conversation } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Hello',
    });
    expect(chunks.at(-1)).toMatchObject({
      type: 'finish',
      messageMetadata: { status: 'failed' },
    });
    expect(metadataOf(answerOf(conversation)).error).toContain("refused Artemis's key");
  });

  it('needs Melious set up', async () => {
    const test = createArtemisTest({ services: {} });
    const { response } = await test.post(test.signedIn(), {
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
    const retried = await test.post(
      grace,
      { kind: 'message', parentId: null, text: 'Mine?' },
      started.conversationId,
    );
    expect(retried.response.status).toBe(404);
  });

  it('starts a conversation under the id its client chose, by a first message only', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const hello = { kind: 'message', parentId: null, text: 'Hello' } as const;

    expect((await test.post(ada, hello, 'not-a-uuid')).response.status).toBe(400);
    const reply = { ...hello, parentId: randomUUID() };
    expect((await test.post(ada, reply)).response.status).toBe(404);
    const retry = { kind: 'retry', messageId: randomUUID() };
    expect((await test.post(ada, retry)).response.status).toBe(404);

    const conversationId = randomUUID();
    const { started } = await test.send(ada, hello, conversationId);
    expect(started.conversationId).toBe(conversationId);
    expect((await test.conversation(ada, conversationId)).id).toBe(conversationId);
  });

  it('tells no answer is being written once it ended', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const { started } = await test.send(ada, { kind: 'message', parentId: null, text: 'Hello' });

    const turn = fillPath(ARTEMIS_API_PATHS.turn, { conversationId: started.conversationId });
    expect((await test.call('GET', turn, ada)).status).toBe(204);
    expect(await test.follow(ada, started.conversationId)).toEqual([]);
  });

  it('marks a conversation unread when its answer ended unseen, until it is shown', async () => {
    const test = createArtemisTest();
    let release = () => {};
    test.melious.script.push({
      blocks: [{ type: 'text', text: 'Done at last.' }],
      hold: new Promise<void>((resolve) => {
        release = resolve;
      }),
    });
    const ada = test.signedIn();
    const list = async () =>
      (await (
        await test.call('GET', ARTEMIS_API_PATHS.conversations, ada)
      ).json()) as ConversationSummary[];

    // Its client went as the answer was being written.
    const { conversationId } = await test.start(ada, {
      kind: 'message',
      parentId: null,
      text: 'Take your time.',
    });
    expect(await list()).toMatchObject([{ id: conversationId, running: true, unread: false }]);
    release();
    await until(async () => (await list())[0]?.running === false);
    expect(await list()).toMatchObject([{ id: conversationId, running: false, unread: true }]);

    // Shown, it is read.
    const shown = await test.conversation(ada, conversationId);
    expect(shown.unread).toBe(false);
    expect(await list()).toMatchObject([{ id: conversationId, unread: false }]);

    // Followed to its end, an answer is seen.
    await test.send(
      ada,
      { kind: 'message', parentId: answerOf(shown).id, text: 'Thanks.' },
      conversationId,
    );
    expect(await list()).toMatchObject([{ id: conversationId, unread: false }]);
  });

  it('goes back to the versions shown last when a branch is shown again', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const { started, conversation } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Hello',
    });
    const { conversationId } = started;
    const branch = async (messageId: string) => {
      await tick();
      const shown = await test.call(
        'PUT',
        fillPath(ARTEMIS_API_PATHS.branch, { conversationId }),
        ada,
        { messageId },
      );
      return (await shown.json()) as Conversation;
    };
    const first = answerOf(conversation);
    // Two versions of the next message: "More!" the latest.
    const more = await test.send(
      ada,
      { kind: 'message', parentId: first.id, text: 'More' },
      conversationId,
    );
    await tick();
    await test.send(ada, { kind: 'message', parentId: first.id, text: 'More!' }, conversationId);
    // "More" shown again, then the first answer written again.
    await branch(personOf(more.conversation, 2).id);
    await tick();
    const again = await test.send(ada, { kind: 'retry', messageId: first.id }, conversationId);
    expect(again.conversation.messages).toHaveLength(2);

    // Back to the first answer: on by "More", the version shown last, not the latest.
    const back = await branch(first.id);
    expect(textOf(personOf(back, 2))).toBe('More');
    expect(answerOf(back).id).toBe(answerOf(more.conversation).id);
  });
});
