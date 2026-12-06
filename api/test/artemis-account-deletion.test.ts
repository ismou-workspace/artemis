import {
  ARTEMIS_API_PATHS,
  type ConversationFile,
  type ConversationSummary,
  DEFAULT_CHAT_MODEL,
  type Preferences,
} from '@ismou-workspace/artemis-contracts';
import {
  APP_PROTOCOL_PATHS,
  SECURITY_EVENT_CONTENT_TYPE,
  SECURITY_EVENTS,
} from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import { ADA, createArtemisTest, GRACE } from './support/artemis-test-app';

describe('account deletion', () => {
  it("drops the deleted account's conversations, their files and its preferences", async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const grace = test.signedIn(GRACE);
    const file = (await (
      await test.upload(ada, new File(['notes'], 'notes.txt', { type: 'text/plain' }))
    ).json()) as ConversationFile;
    await test.send(ada, { kind: 'message', parentId: null, text: 'Hello', fileIds: [file.id] });
    await test.upload(ada, new File(['draft'], 'draft.txt', { type: 'text/plain' }));
    await test.call('PUT', ARTEMIS_API_PATHS.preferences, ada, {
      instructions: 'Be brief.',
      memory: false,
      model: 'claude-haiku-5-5',
    });
    const { started: graces } = await test.send(grace, {
      kind: 'message',
      parentId: null,
      text: 'Hello',
    });
    expect(test.storage.size).toBe(2);

    const notice = async () =>
      test.app.request(APP_PROTOCOL_PATHS.events, {
        method: 'POST',
        headers: { 'content-type': SECURITY_EVENT_CONTENT_TYPE },
        body: await test.core.securityEvent(SECURITY_EVENTS.accountDeleted, ADA.id),
      });
    // The core may announce it twice.
    expect((await notice()).status).toBe(202);
    expect((await notice()).status).toBe(202);

    expect(test.storage.size).toBe(0);
    expect((await test.call('GET', ARTEMIS_API_PATHS.conversations, ada)).status).toBe(401);
    const adaAgain = test.signedIn();
    expect(
      await (await test.call('GET', ARTEMIS_API_PATHS.conversations, adaAgain)).json(),
    ).toEqual([]);
    expect(
      (await (
        await test.call('GET', ARTEMIS_API_PATHS.preferences, adaAgain)
      ).json()) as Preferences,
    ).toMatchObject({ instructions: '', model: DEFAULT_CHAT_MODEL });
    const gracesList = (await (
      await test.call('GET', ARTEMIS_API_PATHS.conversations, grace)
    ).json()) as ConversationSummary[];
    expect(gracesList.map(({ id }) => id)).toEqual([graces.conversationId]);
  });
});
