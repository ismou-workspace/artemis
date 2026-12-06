import {
  ARTEMIS_API_PATHS,
  DEFAULT_CHAT_MODEL,
  MAX_INSTRUCTIONS_LENGTH,
  type Preferences,
} from '@ismou-workspace/artemis-contracts';
import { describe, expect, it } from 'vitest';
import { createArtemisTest, GRACE } from '../../support/artemis-test-app';

const CHANGED: Preferences = {
  instructions: 'Answer in short sentences.',
  memory: false,
  model: 'claude-sonnet-5-5',
};

describe('preferences', () => {
  it('are the defaults until changed, then each account its own', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const read = async (cookie: string) =>
      (await (await test.call('GET', ARTEMIS_API_PATHS.preferences, cookie)).json()) as Preferences;

    expect(await read(ada)).toEqual({ instructions: '', memory: true, model: DEFAULT_CHAT_MODEL });

    const saved = await test.call('PUT', ARTEMIS_API_PATHS.preferences, ada, {
      ...CHANGED,
      instructions: `  ${CHANGED.instructions}  `,
    });
    expect(saved.status).toBe(200);
    expect(await saved.json()).toEqual(CHANGED);
    expect(await read(ada)).toEqual(CHANGED);
    expect((await read(test.signedIn(GRACE))).model).toBe(DEFAULT_CHAT_MODEL);
  });

  it('refuses instructions too long, or a model Artemis has not', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const status = async (body: unknown) =>
      (await test.call('PUT', ARTEMIS_API_PATHS.preferences, ada, body)).status;

    expect(
      await status({ ...CHANGED, instructions: 'a'.repeat(MAX_INSTRUCTIONS_LENGTH + 1) }),
    ).toBe(400);
    expect(await status({ ...CHANGED, model: 'gpt-5' })).toBe(400);
  });

  it('shape the answers: the model new conversations start with, and the instructions', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    await test.call('PUT', ARTEMIS_API_PATHS.preferences, ada, CHANGED);

    const { conversation } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Hello',
    });

    const [request] = test.claude.requests;
    expect(request?.model).toBe('claude-sonnet-5-5');
    expect(String(request?.system)).toContain(CHANGED.instructions);
    expect(conversation.messages.at(-1)).toMatchObject({ model: 'claude-sonnet-5-5' });
  });
});
