import { ARTEMIS_API_PATHS, type Preferences } from '@ismou-workspace/artemis-contracts';
import { describe, expect, it } from 'vitest';
import { createArtemisTest, GRACE } from '../../support/artemis-test-app';
import { answerOf, metadataOf } from '../../support/ui-messages';

const CHANGED: Preferences = {
  memory: false,
  developerMode: true,
};

describe('preferences', () => {
  it('are the defaults until changed, then each account its own', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const read = async (cookie: string) =>
      (await (await test.call('GET', ARTEMIS_API_PATHS.preferences, cookie)).json()) as Preferences;

    expect(await read(ada)).toEqual({ memory: true, developerMode: false });

    const saved = await test.call('PUT', ARTEMIS_API_PATHS.preferences, ada, CHANGED);
    expect(saved.status).toBe(200);
    // Memory is always on: only developer mode is kept.
    const kept: Preferences = { memory: true, developerMode: true };
    expect(await saved.json()).toEqual(kept);
    expect(await read(ada)).toEqual(kept);
    expect(await read(test.signedIn(GRACE))).toEqual({ memory: true, developerMode: false });
  });

  it('refuses a change that leaves a preference out', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const status = async (body: unknown) =>
      (await test.call('PUT', ARTEMIS_API_PATHS.preferences, ada, body)).status;

    expect(await status({ memory: true })).toBe(400);
  });

  it('write the answer at the fixed effort, whatever they are set to', async () => {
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
    expect(metadataOf(answerOf(conversation)).status).toBe('complete');
  });
});
