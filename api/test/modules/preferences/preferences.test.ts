import {
  ARTEMIS_API_PATHS,
  DEFAULT_EFFORT,
  MAX_INSTRUCTIONS_LENGTH,
  type Preferences,
} from '@ismou-workspace/artemis-contracts';
import { describe, expect, it } from 'vitest';
import { createArtemisTest, GRACE } from '../../support/artemis-test-app';
import { answerOf, metadataOf } from '../../support/ui-messages';

const CHANGED: Preferences = {
  instructions: 'Answer in short sentences.',
  memory: false,
  effort: 'high',
};

describe('preferences', () => {
  it('are the defaults until changed, then each account its own', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const read = async (cookie: string) =>
      (await (await test.call('GET', ARTEMIS_API_PATHS.preferences, cookie)).json()) as Preferences;

    expect(await read(ada)).toEqual({ instructions: '', memory: true, effort: DEFAULT_EFFORT });

    const saved = await test.call('PUT', ARTEMIS_API_PATHS.preferences, ada, {
      ...CHANGED,
      instructions: `  ${CHANGED.instructions}  `,
    });
    expect(saved.status).toBe(200);
    // Memory is always on and the effort always high: only the instructions are kept.
    const kept: Preferences = {
      instructions: CHANGED.instructions,
      memory: true,
      effort: DEFAULT_EFFORT,
    };
    expect(await saved.json()).toEqual(kept);
    expect(await read(ada)).toEqual(kept);
    expect((await read(test.signedIn(GRACE))).instructions).toBe('');
  });

  it('refuses instructions too long, or an effort Artemis has not', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const status = async (body: unknown) =>
      (await test.call('PUT', ARTEMIS_API_PATHS.preferences, ada, body)).status;

    expect(
      await status({ ...CHANGED, instructions: 'a'.repeat(MAX_INSTRUCTIONS_LENGTH + 1) }),
    ).toBe(400);
    expect(await status({ ...CHANGED, effort: 'auto' })).toBe(400);
  });

  it('shape the answers: the effort new conversations start with, and the instructions', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    await test.call('PUT', ARTEMIS_API_PATHS.preferences, ada, CHANGED);

    const { conversation } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Hello',
    });

    const [request] = test.melious.requests;
    expect(request?.output_config).toEqual({ effort: 'high' });
    // The instructions are the Artemis agent's text, in the system context of the message.
    expect(String(request?.system)).not.toContain(CHANGED.instructions);
    expect(JSON.stringify(request?.messages)).toContain(CHANGED.instructions);
    expect(metadataOf(answerOf(conversation)).effort).toBe('high');
  });
});
