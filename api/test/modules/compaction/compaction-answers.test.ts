import {
  ARTEMIS_API_PATHS,
  type ConversationCompaction,
  type TurnInput,
} from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import { ADA, createArtemisTest } from '../../support/artemis-test-app';

/** What the compactor writes for the turns it covers: the fake Melious answers it as the title. */
const SUMMARY = JSON.stringify({
  small: 'The engines were compared.',
  detailed: '## Intent and context\nThe engines were compared.',
  keywords: ['engines'],
});

/**
 * Four turns, each about 18,000 tokens: past the trigger, with the newest turn kept verbatim and
 * the three before it compacted. Each turn carries a word of its own, to see what the model gets.
 */
const WORDS = ['alpha', 'bravo', 'charlie', 'delta'];
const textOf = (index: number) => `${WORDS[index]} ${'engines '.repeat(6_000)}`;

/** The text of a request's messages, as Melious receives it. */
function sentTo(body: unknown): string {
  return JSON.stringify((body as { messages?: unknown }).messages ?? []);
}

describe('an answer after a compacted span', () => {
  it('is written without the compacted turns, with the summary of them first', async () => {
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
    for (let index = 0; index < WORDS.length; index++) {
      const { conversation } = await test.send(
        administrator,
        { kind: 'message', parentId, text: textOf(index) } satisfies TurnInput,
        conversationId,
      );
      conversationId = conversation.id;
      parentId = conversation.messages.at(-1)?.id ?? null;
    }
    if (!conversationId) throw new Error('The conversation has no id.');

    // The compaction runs after the answer, asynchronously: wait for its span to be written.
    const compaction = fillPath(ARTEMIS_API_PATHS.compaction, { conversationId });
    const read = async () =>
      (await (await test.call('GET', compaction, administrator)).json()) as ConversationCompaction;
    for (let attempt = 0; attempt < 500 && (await read()).spans.length === 0; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    const { spans, budget } = await read();
    expect(spans[0]).toMatchObject({
      firstTurn: 1,
      lastTurn: 3,
      small: 'The engines were compared.',
    });
    // Three turns are covered, the newest one is kept verbatim, and its summary is shown.
    expect(budget).toMatchObject({ compactedTurns: 3, turns: 1, summariesShown: 1 });

    await test.send(
      administrator,
      { kind: 'message', parentId, text: 'echo question' } satisfies TurnInput,
      conversationId,
    );

    const sent = sentTo(test.melious.requests.at(-1));
    expect(sent).toContain('<conversation_memory>');
    expect(sent).toContain('The engines were compared.');
    // The compacted turns leave the model's context; the newest turn stays verbatim.
    for (const word of ['alpha ', 'bravo ', 'charlie ']) expect(sent).not.toContain(word);
    expect(sent).toContain('delta ');
    expect(sent).toContain('echo question');
  });
});
