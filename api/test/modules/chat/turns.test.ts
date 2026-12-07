import {
  ARTEMIS_API_PATHS,
  type AssistantMessage,
  type Conversation,
  DEFAULT_EFFORT,
  type PersonMessage,
  TOOL_NAMES,
  type TurnStarted,
  VISUAL_LANGUAGES,
} from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import {
  containerIdOf,
  createArtemisTest,
  GRACE,
  NEW_CONTAINER,
  type ScriptedBlock,
  skillsOf,
} from '../../support/artemis-test-app';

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

const BABBAGE = { title: 'Charles Babbage', url: 'https://example.org/babbage' };

/** Claude searching the web for Babbage, and what it found. */
const searched: ScriptedBlock[] = [
  {
    type: 'server_tool_use',
    id: 'srvtoolu_search',
    name: TOOL_NAMES.webSearch,
    input: { query: 'Babbage' },
  },
  {
    type: 'result',
    block: {
      type: 'web_search_tool_result',
      tool_use_id: 'srvtoolu_search',
      content: [
        {
          type: 'web_search_result',
          ...BABBAGE,
          encrypted_content: 'encrypted',
          page_age: null,
        },
      ],
    },
  },
];

describe('turns', () => {
  it('answers a first message with Haiku, streams it, and names the conversation', async () => {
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
      model: 'claude-haiku-5-5',
      effort: DEFAULT_EFFORT,
      status: 'complete',
      parts: [
        { kind: 'thinking', text: 'They ask about Babbage.' },
        { kind: 'text', text: 'Babbage designed it.', sources: [] },
      ],
    });

    const [request] = test.claude.requests;
    expect(request).toMatchObject({
      model: 'claude-haiku-5-5',
      thinking: { type: 'adaptive', display: 'summarized' },
      output_config: { effort: DEFAULT_EFFORT },
      cache_control: { type: 'ephemeral' },
    });
    // A new container, with Anthropic's skills.
    expect(containerIdOf(request)).toBeUndefined();
    expect(skillsOf(request)).toEqual(
      ['xlsx', 'pptx', 'docx', 'pdf'].map((skill_id) => ({
        type: 'anthropic',
        skill_id,
        version: 'latest',
      })),
    );
    const system = String(request?.system);
    expect(system).toContain('talking with Ada Lovelace');
    // It teaches every visual the web client draws, by its fence.
    for (const language of Object.values(VISUAL_LANGUAGES)) {
      expect(system).toContain(`\`\`\`${language}\n`);
    }
    const tools = (request?.tools ?? []) as { name: string; type?: string }[];
    expect(tools.map(({ type, name }) => type ?? name)).toEqual([
      'web_search_20260209',
      'web_fetch_20260209',
      'code_execution_20260521',
      'memory_20250818',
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

  it('tells how long the prompt of its latest request was, cached or not', async () => {
    const test = createArtemisTest();
    test.claude.script.push({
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

    expect(answerOf(conversation).promptTokens).toBe(112_500);
  });

  it('keeps the conversation in its container, and in a new one once it expired', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const { started, conversation } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Hello',
    });

    const next = await test.send(
      ada,
      { kind: 'message', parentId: answerOf(conversation).id, text: 'Again' },
      started.conversationId,
    );
    expect(containerIdOf(test.claude.requests[1])).toBe(NEW_CONTAINER);

    test.claude.expired.add(NEW_CONTAINER);
    test.claude.container = 'container_fresh';
    const last = await test.send(
      ada,
      { kind: 'message', parentId: answerOf(next.conversation).id, text: 'Still there?' },
      started.conversationId,
    );
    expect(answerOf(last.conversation).status).toBe('complete');
    expect(test.claude.requests.slice(2).map(containerIdOf)).toEqual([NEW_CONTAINER, undefined]);

    await test.send(
      ada,
      { kind: 'message', parentId: answerOf(last.conversation).id, text: 'And now?' },
      started.conversationId,
    );
    expect(containerIdOf(test.claude.requests.at(-1))).toBe('container_fresh');
  });

  it('searches the web with Claude, the pages found and cited shown', async () => {
    const test = createArtemisTest();
    test.claude.script.push({
      blocks: [...searched, { type: 'text', text: 'Babbage designed it.', citations: [BABBAGE] }],
    });
    const ada = test.signedIn();

    const { started, conversation } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Look Babbage up.',
    });

    expect(answerOf(conversation).parts).toMatchObject([
      {
        kind: 'tool',
        id: 'srvtoolu_search',
        tool: TOOL_NAMES.webSearch,
        input: { query: 'Babbage' },
        status: 'done',
        result: { sources: [BABBAGE], error: null },
      },
      { kind: 'text', text: 'Babbage designed it.', sources: [BABBAGE] },
    ]);
    // A call of Claude's tools lasts from its call to its result.
    for (const part of answerOf(conversation).parts) {
      expect(Date.parse(part.endedAt ?? '')).toBeGreaterThanOrEqual(
        Date.parse(part.startedAt ?? ''),
      );
    }

    await test.send(
      ada,
      { kind: 'message', parentId: answerOf(conversation).id, text: 'Thanks!' },
      started.conversationId,
    );
    // Claude is given its search back as it wrote it, citations included.
    const [, answer] = messagesOf(test.claude.requests[1]);
    expect(answer?.content.map((block) => block.type)).toEqual([
      'server_tool_use',
      'web_search_tool_result',
      'text',
    ]);
    expect(answer?.content[2]?.citations).toMatchObject([
      { type: 'web_search_result_location', url: BABBAGE.url },
    ]);
  });

  it('says what a tool of Claude failed with', async () => {
    const test = createArtemisTest();
    test.claude.script.push({
      blocks: [
        { ...searched[0], id: 'srvtoolu_failed' } as ScriptedBlock,
        {
          type: 'result',
          block: {
            type: 'web_search_tool_result',
            tool_use_id: 'srvtoolu_failed',
            content: { type: 'web_search_tool_result_error', error_code: 'too_many_requests' },
          },
        },
        { type: 'text', text: 'The search failed.' },
      ],
    });

    const { conversation } = await test.send(test.signedIn(), {
      kind: 'message',
      parentId: null,
      text: 'Search.',
    });

    expect(answerOf(conversation).parts[0]).toMatchObject({
      kind: 'tool',
      status: 'failed',
      result: { error: 'too many requests' },
    });
  });

  it('keeps the files Claude makes with the conversation, served to its owner', async () => {
    const test = createArtemisTest();
    const made = test.claudeMade('report.csv', 'text/csv', 'year,engine\n1837,analytical\n');
    test.claude.script.push({
      blocks: [
        {
          type: 'server_tool_use',
          id: 'srvtoolu_bash',
          name: TOOL_NAMES.bash,
          input: { command: 'python make.py' },
        },
        {
          type: 'result',
          block: {
            type: 'bash_code_execution_tool_result',
            tool_use_id: 'srvtoolu_bash',
            content: {
              type: 'bash_code_execution_result',
              stdout: 'Written.',
              stderr: '',
              return_code: 0,
              content: [{ type: 'bash_code_execution_output', file_id: made }],
            },
          },
        },
        { type: 'text', text: 'Here is [report.csv](artemis-file:report.csv).' },
      ],
    });
    const ada = test.signedIn();

    const { started, conversation } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Make a report.',
    });

    const [tool] = answerOf(conversation).parts;
    expect(tool).toMatchObject({
      kind: 'tool',
      tool: TOOL_NAMES.bash,
      input: { command: 'python make.py' },
      status: 'done',
      result: {
        output: 'Written.',
        exitCode: 0,
        files: [{ name: 'report.csv', contentType: 'text/csv', origin: 'assistant' }],
      },
    });
    const file = tool?.kind === 'tool' ? tool.result?.files[0] : undefined;
    const path = fillPath(ARTEMIS_API_PATHS.fileContent, { fileId: file?.id ?? '' });
    const served = await test.call('GET', path, ada);
    expect(await served.text()).toBe('year,engine\n1837,analytical\n');
    expect((await test.call('GET', path, test.signedIn(GRACE))).status).toBe(404);

    // Deleted with its conversation, at Anthropic too.
    await test.call(
      'DELETE',
      fillPath(ARTEMIS_API_PATHS.conversation, { conversationId: started.conversationId }),
      ada,
    );
    expect(test.claude.deleted).toEqual([made]);
  });

  it('takes up an answer Claude paused, its tools still running', async () => {
    const test = createArtemisTest();
    test.claude.script.push(
      { blocks: [searched[0] as ScriptedBlock], stopReason: 'pause_turn' },
      {
        blocks: [
          searched[1] as ScriptedBlock,
          { type: 'text', text: 'Found him.', citations: [BABBAGE] },
        ],
      },
    );

    const { events, conversation } = await test.send(test.signedIn(), {
      kind: 'message',
      parentId: null,
      text: 'Look Babbage up.',
    });

    // Its call, shown while it paused, ends with the result of the next request.
    expect(events).toContainEqual({
      type: 'part',
      index: 0,
      part: expect.objectContaining({ id: 'srvtoolu_search', status: 'done' }),
    });
    expect(test.claude.requests).toHaveLength(2);
    const after = messagesOf(test.claude.requests[1]);
    expect(after.map((message) => message.role)).toEqual(['user', 'assistant']);
    expect(after[1]?.content).toMatchObject([{ type: 'server_tool_use', id: 'srvtoolu_search' }]);
    expect(answerOf(conversation)).toMatchObject({
      status: 'complete',
      parts: [
        { kind: 'tool', status: 'done', result: { sources: [BABBAGE] } },
        { kind: 'text', text: 'Found him.' },
      ],
    });
  });

  it("runs Artemis's tools, checking their input, and gives Claude every step back", async () => {
    const test = createArtemisTest();
    test.claude.script.push(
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
      { kind: 'thinking' },
      { kind: 'tool', id: 'toolu_1', status: 'failed' },
      { kind: 'tool', id: 'toolu_2', status: 'failed' },
      { kind: 'text', text: 'I could not.' },
    ]);
    const after = messagesOf(test.claude.requests[1]);
    expect(after.map((message) => message.role)).toEqual(['user', 'assistant', 'user']);
    expect(after[1]?.content[0]).toMatchObject({ type: 'thinking', signature: 'signature-0' });
    expect(after[2]?.content).toMatchObject([
      { tool_use_id: 'toolu_1', is_error: true, content: expect.stringContaining('Invalid input') },
      { tool_use_id: 'toolu_2', is_error: true, content: 'There is no tool named unknown_tool.' },
    ]);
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
      { kind: 'retry', messageId: first.id, effort: 'max' },
      started.conversationId,
    );
    const second = answerOf(again.conversation);
    expect(second).toMatchObject({ effort: 'max', parts: [{ kind: 'text', text: 'Second.' }] });
    expect(test.claude.requests[1]?.output_config).toEqual({ effort: 'max' });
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
      { kind: 'message', parentId: null, text: 'Another' },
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

  it('keeps what was written of an answer cut short', async () => {
    const test = createArtemisTest();
    test.claude.script.push({
      blocks: [{ type: 'text', text: 'A long story' }],
      stopReason: 'max_tokens',
    });

    const { conversation } = await test.send(test.signedIn(), {
      kind: 'message',
      parentId: null,
      text: 'Tell me everything.',
    });

    expect(answerOf(conversation)).toMatchObject({
      status: 'failed',
      error: 'The answer grew too long and was cut.',
      parts: [{ kind: 'text', text: 'A long story' }],
    });
  });

  it('says why Claude did not answer', async () => {
    const test = createArtemisTest();
    test.claude.script.push({ blocks: [], stopReason: 'refusal' });
    const ada = test.signedIn();
    const declined = await test.send(ada, { kind: 'message', parentId: null, text: 'Hello' });
    expect(answerOf(declined.conversation).error).toBe('Claude declined to answer this.');

    test.claude.refuses = true;
    const { events, conversation } = await test.send(ada, {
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
