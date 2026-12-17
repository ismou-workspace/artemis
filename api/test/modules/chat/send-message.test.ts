import { TOOL_NAMES } from '@ismou-workspace/artemis-contracts';
import { describe, expect, it } from 'vitest';
import { createArtemisTest } from '../../support/artemis-test-app';
import { answerOf } from '../../support/ui-messages';

describe('send_message', () => {
  it('sends a message while the answer goes on: its input is kept as the answer’s part', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    test.melious.script.push(
      {
        blocks: [
          {
            type: 'tool_use',
            id: 'toolu_message',
            name: TOOL_NAMES.sendMessage,
            input: { text: 'Looking it up.' },
          },
        ],
        stopReason: 'tool_use',
      },
      { blocks: [{ type: 'text', text: 'It is sunny.' }] },
    );

    const { conversation } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Weather?',
    });

    expect(test.melious.requests[1]?.messages).toContainEqual({
      role: 'user',
      content: [{ type: 'tool_result', tool_use_id: 'toolu_message', content: 'Sent.' }],
    });
    expect(answerOf(conversation).parts).toContainEqual(
      expect.objectContaining({
        type: `tool-${TOOL_NAMES.sendMessage}`,
        input: { text: 'Looking it up.' },
      }),
    );
  });
});
