import { ARTEMIS_API_PATHS, TOOL_NAMES } from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import { createArtemisTest, type ScriptedBlock } from '../../support/artemis-test-app';
import { answerOf, metadataOf } from '../../support/ui-messages';

type RequestMessage = { role: string; content: Record<string, unknown>[] };

const messagesOf = (request: Record<string, unknown> | undefined) =>
  (request?.messages ?? []) as RequestMessage[];

/** Waits until `condition` holds, or fails after a second. */
async function until(condition: () => boolean): Promise<void> {
  for (let tries = 0; !condition(); tries++) {
    if (tries > 100) throw new Error('Timed out.');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

/** A Melious-hosted web search: a step that runs a tool, so the answer asks Melious again. */
const searched: ScriptedBlock[] = [
  { type: 'tool_use', id: 'toolu_search', name: TOOL_NAMES.webSearch, input: { query: 'Babbage' } },
];

describe('a steer', () => {
  it('joins the answer between its steps, and is given to Melious after their results', async () => {
    const test = createArtemisTest();
    let release = () => {};
    test.melious.script.push({
      blocks: [{ type: 'text', text: 'Searching.' }, ...searched],
      stopReason: 'tool_use',
      hold: new Promise<void>((resolve) => {
        release = resolve;
      }),
    });
    test.melious.script.push({ blocks: [{ type: 'text', text: 'Found it.' }] });
    const ada = test.signedIn();
    const { conversationId } = await test.start(ada, {
      kind: 'message',
      parentId: null,
      text: 'Who wrote the Analytical Engine?',
    });
    const following = test.follow(ada, conversationId);
    await until(() => test.melious.requests.length === 1);

    const steered = await test.post(
      ada,
      { kind: 'steer', text: 'And the date, please.' },
      conversationId,
    );
    expect(steered.response.status).toBe(204);
    release();
    const chunks = await following;

    expect(chunks.some((chunk) => chunk.type === 'data-steer')).toBe(true);
    expect(chunks.at(-1)).toMatchObject({
      type: 'finish',
      messageMetadata: { status: 'complete' },
    });
    // The second request gives the steer after the results of the tool, in the same turn.
    const second = messagesOf(test.melious.requests[1]);
    const withSteer = second.find(
      (message) =>
        message.role === 'user' && JSON.stringify(message.content).includes('And the date'),
    );
    expect(withSteer?.content[0]).toMatchObject({ type: 'tool_result' });
    // The answer shows it where it joined: after the tool, before the next text.
    const answer = answerOf(await test.conversation(ada, conversationId));
    expect(answer.parts.map((part) => part.type)).toEqual([
      'text',
      `tool-${TOOL_NAMES.webSearch}`,
      'data-steer',
      'text',
    ]);
    expect(answer.parts[2]).toMatchObject({
      type: 'data-steer',
      data: { text: 'And the date, please.', fileIds: [], entities: [] },
    });
  });

  it('asks Melious again when it is sent as Melious was done', async () => {
    const test = createArtemisTest();
    let release = () => {};
    test.melious.script.push({
      blocks: [{ type: 'text', text: 'Done for now.' }],
      hold: new Promise<void>((resolve) => {
        release = resolve;
      }),
    });
    test.melious.script.push({ blocks: [{ type: 'text', text: 'Glad to help more.' }] });
    const ada = test.signedIn();
    const { conversationId } = await test.start(ada, {
      kind: 'message',
      parentId: null,
      text: 'Hello.',
    });
    const following = test.follow(ada, conversationId);
    await until(() => test.melious.requests.length === 1);
    await test.post(ada, { kind: 'steer', text: 'One more thing.' }, conversationId);
    release();
    await following;

    expect(test.melious.requests).toHaveLength(2);
    const second = messagesOf(test.melious.requests[1]);
    expect(JSON.stringify(second.at(-1))).toContain('One more thing.');
    const answer = answerOf(await test.conversation(ada, conversationId));
    expect(answer.parts.map((part) => part.type)).toEqual(['text', 'data-steer', 'text']);
    expect(metadataOf(answer).status).toBe('complete');
  });

  it('is refused with 409 when no answer is being written', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const { started } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Hello.',
    });

    const { response } = await test.post(
      ada,
      { kind: 'steer', text: 'Too late.' },
      started.conversationId,
    );
    expect(response.status).toBe(409);
  });

  it('is kept by an answer stopped before it wrote it, and given to the next request', async () => {
    const test = createArtemisTest();
    test.melious.script.push({
      blocks: [{ type: 'text', text: 'Partial' }],
      hold: new Promise<void>(() => {}),
    });
    test.melious.script.push({ blocks: [{ type: 'text', text: 'Noted.' }] });
    const ada = test.signedIn();
    const { conversationId } = await test.start(ada, {
      kind: 'message',
      parentId: null,
      text: 'Write a lot.',
    });
    const following = test.follow(ada, conversationId);
    await until(() => test.melious.requests.length === 1);
    await test.post(ada, { kind: 'steer', text: 'Stop at three.' }, conversationId);

    const stopped = fillPath(ARTEMIS_API_PATHS.turn, { conversationId });
    expect((await test.call('DELETE', stopped, ada)).status).toBe(204);
    await following;
    const answer = answerOf(await test.conversation(ada, conversationId));
    expect(metadataOf(answer).status).toBe('stopped');
    expect(answer.parts.map((part) => part.type)).toEqual(['text', 'data-steer']);

    const { conversation } = await test.send(
      ada,
      { kind: 'message', parentId: answer.id, text: 'Go on.' },
      conversationId,
    );
    expect(conversation.messages.length).toBeGreaterThan(2);
    expect(JSON.stringify(test.melious.requests.at(-1))).toContain('Stop at three.');
  });
});
