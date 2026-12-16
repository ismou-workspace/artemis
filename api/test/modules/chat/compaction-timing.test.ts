import {
  ARTEMIS_API_PATHS,
  type ConversationCompaction,
  type TurnInput,
} from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import { ADA, createArtemisTest } from '../../support/artemis-test-app';
import { answerOf } from '../../support/ui-messages';

/** What the compactor writes for the turns it covers: the fake Melious answers it as the title. */
const SUMMARY = JSON.stringify({
  small: 'The engines were compared.',
  detailed: '## Intent and context\nThe engines were compared.',
  keywords: ['engines'],
});

/** Big turns: three of them stay under the trigger, the fourth one passes it. */
const big = (word: string) => `${word} ${'engines '.repeat(6_000)}`;

/** How long a compaction that was wrongly scheduled would take to be written, here. */
const SETTLE_MS = 150;

describe('when a conversation is compacted', () => {
  /** Three big turns written, and the conversation's id and last answer's id. */
  async function threeTurns() {
    const test = createArtemisTest();
    const administrator = test.signedIn(ADA, true);
    test.melious.title = SUMMARY;
    await test.call('PUT', ARTEMIS_API_PATHS.preferences, administrator, {
      instructions: '',
      memory: true,
      developerMode: true,
    });
    let parentId: string | null = null;
    let conversationId: string | undefined;
    for (const word of ['alpha', 'bravo', 'charlie']) {
      const { conversation } = await test.send(
        administrator,
        { kind: 'message', parentId, text: big(word) } satisfies TurnInput,
        conversationId,
      );
      conversationId = conversation.id;
      parentId = conversation.messages.at(-1)?.id ?? null;
    }
    if (!conversationId) throw new Error('The conversation has no id.');
    return { test, administrator, conversationId, parentId };
  }

  /** The chunks written for the conversation, once the background has had its time. */
  async function spansAfterSettling(
    test: Awaited<ReturnType<typeof threeTurns>>['test'],
    administrator: string,
    conversationId: string,
  ) {
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
    const compaction = fillPath(ARTEMIS_API_PATHS.compaction, { conversationId });
    const body = (await (
      await test.call('GET', compaction, administrator)
    ).json()) as ConversationCompaction;
    return body.spans;
  }

  it('is not scheduled when the turn past the trigger is stopped', async () => {
    const { test, administrator, conversationId, parentId } = await threeTurns();
    test.melious.script.push({
      blocks: [{ type: 'text', text: 'Partial' }],
      hold: new Promise<void>(() => {}),
    });
    const { conversationId: id } = await test.start(
      administrator,
      { kind: 'message', parentId, text: big('delta') } satisfies TurnInput,
      conversationId,
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    const stopped = await test.call(
      'DELETE',
      fillPath(ARTEMIS_API_PATHS.turn, { conversationId: id }),
      administrator,
    );
    expect(stopped.status).toBe(204);
    expect(await spansAfterSettling(test, administrator, conversationId)).toEqual([]);
  });

  it('is not scheduled when the turn past the trigger failed', async () => {
    const { test, administrator, conversationId, parentId } = await threeTurns();
    test.melious.script.push({ blocks: [], stopReason: 'refusal' });
    const { conversation } = await test.send(
      administrator,
      { kind: 'message', parentId, text: big('delta') } satisfies TurnInput,
      conversationId,
    );
    expect(answerOf(conversation).metadata).toMatchObject({ status: 'failed' });
    expect(await spansAfterSettling(test, administrator, conversationId)).toEqual([]);
  });
});
