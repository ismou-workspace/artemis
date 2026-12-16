import { ARTEMIS_API_PATHS } from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import { createArtemisTest } from '../../support/artemis-test-app';
import { answerOf, metadataOf } from '../../support/ui-messages';

/** How long a stop may take before it is a failure: the client waits for the answer to end. */
const PROMPT_MS = 1000;

/** Resolves with `'timeout'` when `promise` has not settled within `milliseconds`. */
function within<T>(promise: Promise<T>, milliseconds: number): Promise<T | 'timeout'> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => resolve('timeout'), milliseconds);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

describe('stopping an answer', () => {
  it('ends a slow answer at once, saved as stopped, and the stream the client follows ends', async () => {
    const test = createArtemisTest();
    // Melious sends its first block, then never sends another: the answer is slow to come.
    test.melious.script.push({
      blocks: [{ type: 'text', text: 'Partial' }],
      hold: new Promise<void>(() => {}),
    });
    const ada = test.signedIn();
    const { conversationId } = await test.start(ada, {
      kind: 'message',
      parentId: null,
      text: 'Write a lot.',
    });
    const following = test.follow(ada, conversationId);
    await new Promise((resolve) => setTimeout(resolve, 50));

    const turn = fillPath(ARTEMIS_API_PATHS.turn, { conversationId });
    const stopped = await within(Promise.resolve(test.call('DELETE', turn, ada)), PROMPT_MS);
    expect(stopped).not.toBe('timeout');
    expect((stopped as Response).status).toBe(204);

    const chunks = await within(following, PROMPT_MS);
    expect(chunks).not.toBe('timeout');
    expect((chunks as Awaited<typeof following>).at(-1)).toMatchObject({
      type: 'finish',
      messageMetadata: { status: 'stopped', error: null },
    });
    const answer = answerOf(await test.conversation(ada, conversationId));
    expect(metadataOf(answer).status).toBe('stopped');
  });

  it('ends a first message stopped while Melious is still naming the conversation', async () => {
    const test = createArtemisTest();
    test.melious.plainHold = new Promise<void>(() => {});
    test.melious.script.push({
      blocks: [{ type: 'text', text: 'Partial' }],
      hold: new Promise<void>(() => {}),
    });
    const ada = test.signedIn();
    const { conversationId } = await test.start(ada, {
      kind: 'message',
      parentId: null,
      text: 'Write a lot.',
    });
    const following = test.follow(ada, conversationId);
    await new Promise((resolve) => setTimeout(resolve, 50));

    const turn = fillPath(ARTEMIS_API_PATHS.turn, { conversationId });
    const stopped = await within(Promise.resolve(test.call('DELETE', turn, ada)), PROMPT_MS);
    expect(stopped).not.toBe('timeout');
    expect((stopped as Response).status).toBe(204);

    const chunks = await within(following, PROMPT_MS);
    expect(chunks).not.toBe('timeout');
    expect((chunks as Awaited<typeof following>).at(-1)).toMatchObject({
      type: 'finish',
      messageMetadata: { status: 'stopped' },
    });
  });
});
