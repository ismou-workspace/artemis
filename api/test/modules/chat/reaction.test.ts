import { TOOL_NAMES } from '@ismou-workspace/artemis-contracts';
import { describe, expect, it } from 'vitest';
import { createArtemisTest } from '../../support/artemis-test-app';
import { answerOf } from '../../support/ui-messages';

describe('react', () => {
  it('reacts to the last message and the answer goes on with its text', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    test.melious.script.push(
      {
        blocks: [
          {
            type: 'tool_use',
            id: 'toolu_react',
            name: TOOL_NAMES.react,
            input: { emoji: '😂' },
          },
        ],
        stopReason: 'tool_use',
      },
      { blocks: [{ type: 'text', text: 'Ha, indeed.' }] },
    );

    const { conversation } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Funny, no?',
    });

    expect(test.melious.requests[1]?.messages).toContainEqual({
      role: 'user',
      content: [{ type: 'tool_result', tool_use_id: 'toolu_react', content: 'Reacted.' }],
    });
    expect(answerOf(conversation).parts).toContainEqual(
      expect.objectContaining({
        type: `tool-${TOOL_NAMES.react}`,
        input: { emoji: '😂' },
      }),
    );
  });

  it('reacts alone: staying silent ends the turn, with no request after it', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    test.melious.script.push({
      blocks: [
        { type: 'tool_use', id: 'toolu_react', name: TOOL_NAMES.react, input: { emoji: '👍' } },
        { type: 'tool_use', id: 'toolu_silent', name: TOOL_NAMES.staySilent, input: {} },
      ],
      stopReason: 'tool_use',
    });

    const { conversation } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Thanks!',
    });

    expect(test.melious.requests).toHaveLength(1);
    expect(answerOf(conversation).metadata?.status).toBe('complete');
    expect(answerOf(conversation).parts).toContainEqual(
      expect.objectContaining({ type: `tool-${TOOL_NAMES.staySilent}` }),
    );
  });
});
