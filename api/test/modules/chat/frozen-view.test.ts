import {
  ARTEMIS_API_PATHS,
  type ConversationCompaction,
  type TurnInput,
} from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import { ADA, createArtemisTest, type ScriptedBlock } from '../../support/artemis-test-app';
import { answerOf } from '../../support/ui-messages';

/** What the compactor writes for the turns it covers: the fake Melious answers it as the title. */
const SUMMARY = JSON.stringify({
  small: 'The engines were compared.',
  detailed: '## Intent and context\nThe engines were compared.',
  keywords: ['engines'],
});

/** Four big turns, each with a word of its own: past the trigger, so the first three get compacted. */
const WORDS = ['alpha', 'bravo', 'charlie', 'delta'];
const textOf = (index: number) => `${WORDS[index]} ${'engines '.repeat(6_000)}`;

/** The text of a request's messages, as Melious receives it. */
const sentTo = (body: unknown): string =>
  JSON.stringify((body as { messages?: unknown }).messages ?? []);

/** A Melious-hosted web search: the step that runs a tool, so the answer goes to a second request. */
const searched: ScriptedBlock[] = [
  { type: 'tool_use', id: 'toolu_search', name: 'web_search', input: { query: 'engines' } },
];

describe('the view of an answer', () => {
  it('stays as the turn started when a span gets compacted meanwhile', async () => {
    const test = createArtemisTest();
    const administrator = test.signedIn(ADA, true);
    test.melious.title = SUMMARY;
    await test.call('PUT', ARTEMIS_API_PATHS.preferences, administrator, {
      instructions: '',
      memory: true,
      developerMode: true,
    });

    // Three turns: under the trigger, nothing compacted yet.
    let parentId: string | null = null;
    let conversationId: string | undefined;
    for (let index = 0; index < 3; index++) {
      const { conversation } = await test.send(
        administrator,
        { kind: 'message', parentId, text: textOf(index) } satisfies TurnInput,
        conversationId,
      );
      conversationId = conversation.id;
      parentId = conversation.messages.at(-1)?.id ?? null;
    }
    if (!conversationId) throw new Error('The conversation has no id.');

    // The fourth turn ends past the trigger: its span is compacted in the background, held until
    // the test releases it.
    let releaseSummary = () => {};
    test.melious.plainHold = new Promise<void>((resolve) => {
      releaseSummary = resolve;
    });
    const fourth = await test.send(
      administrator,
      { kind: 'message', parentId, text: textOf(3) } satisfies TurnInput,
      conversationId,
    );
    parentId = fourth.conversation.messages.at(-1)?.id ?? null;

    // The turn under test: its first request is held after its first block, then it runs a tool.
    let releaseStream = () => {};
    const before = test.melious.requests.length;
    test.melious.script.push({
      blocks: [{ type: 'text', text: 'Searching.' }, ...searched],
      stopReason: 'tool_use',
      hold: new Promise<void>((resolve) => {
        releaseStream = resolve;
      }),
    });
    test.melious.script.push({ blocks: [{ type: 'text', text: 'Found it.' }] });
    const following = test.start(
      administrator,
      {
        kind: 'message',
        parentId,
        text: 'echo question',
      } satisfies TurnInput,
      conversationId,
    );
    const started = await following;
    const ended = test.follow(administrator, started.conversationId);
    for (let tries = 0; test.melious.requests.length < before + 1; tries++) {
      if (tries > 200) throw new Error('The first request never came.');
      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    // The compaction finishes while the turn waits on its first request.
    releaseSummary();
    const compaction = fillPath(ARTEMIS_API_PATHS.compaction, { conversationId });
    const read = async () =>
      (await (await test.call('GET', compaction, administrator)).json()) as ConversationCompaction;
    for (let tries = 0; (await read()).spans.length === 0; tries++) {
      if (tries > 500) throw new Error('The span was never compacted.');
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    releaseStream();
    await ended;

    // The second request of the turn, after the tool ran, is given the context the turn started with.
    const [first, second] = test.melious.requests.slice(before);
    expect(sentTo(second)).toEqual(expect.stringContaining('alpha '));
    expect(sentTo(second)).toEqual(expect.stringContaining('bravo '));
    expect(sentTo(second)).not.toContain('The engines were compared.');
    expect(sentTo(second)).not.toContain('<conversation_memory>');
    expect(sentTo(second)).toEqual(expect.stringContaining('echo question'));
    expect(sentTo(first)).not.toContain('The engines were compared.');

    // The next turn is given the compacted context.
    const after = await test.conversation(administrator, conversationId);
    expect(answerOf(after).metadata).toMatchObject({ status: 'complete' });
    await test.send(
      administrator,
      {
        kind: 'message',
        parentId: answerOf(after).id,
        text: 'foxtrot question',
      } satisfies TurnInput,
      conversationId,
    );
    const next = sentTo(test.melious.requests.at(-1));
    expect(next).toContain('The engines were compared.');
    expect(next).not.toContain('alpha ');
  });
});
