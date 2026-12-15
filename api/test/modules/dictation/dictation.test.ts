import {
  ARTEMIS_API_PATHS,
  MAX_DICTATION_BYTES,
  type Transcription,
} from '@ismou-workspace/artemis-contracts';
import { describe, expect, it } from 'vitest';
import { createArtemisTest, PUBLIC_URL } from '../../support/artemis-test-app';

/** A recording, as the browser's recorder makes it. */
const recording = (bytes = 'voice') => new File([bytes], 'dictation.webm', { type: 'audio/webm' });

function setup(melious = true) {
  const test = createArtemisTest({ services: { melious } });
  const ada = test.signedIn();
  const dictate = (audio: File | undefined, locale?: string, agentId?: string) => {
    const form = new FormData();
    if (audio) form.set('audio', audio);
    if (locale) form.set('locale', locale);
    if (agentId) form.set('agentId', agentId);
    return test.app.request(ARTEMIS_API_PATHS.transcriptions, {
      method: 'POST',
      headers: { cookie: ada, origin: PUBLIC_URL },
      body: form,
    });
  };
  return { test, dictate };
}

describe('dictation', () => {
  it('transcribes through Melious, with the selected language and a prompt naming Artemis', async () => {
    const { test, dictate } = setup();

    const response = await dictate(recording(), 'fr');
    expect(response.status).toBe(200);
    expect((await response.json()) as Transcription).toEqual({ text: 'Hello Artemis.' });

    const [sent] = test.melious.transcriptions;
    expect(sent?.authorization).toBe('Bearer melious-test-key-1234');
    expect(sent?.form.get('model')).toBe('whisper-large-v3');
    expect(sent?.form.get('language')).toBe('fr');
    expect(sent?.form.get('prompt')).toBe('Ada Lovelace to Artemis through Ismou Workspace.');
    expect((sent?.form.get('file') as File | undefined)?.name).toBe('dictation.webm');
  });

  it('names the agent the message is for in the prompt', async () => {
    const { test, dictate } = setup();
    const ada = test.signedIn();
    const agent = (await (
      await test.call('POST', ARTEMIS_API_PATHS.agents, ada, {
        name: 'Planner',
        color: 'blue',
        form: 'round',
      })
    ).json()) as { id: string };

    expect((await dictate(recording(), 'en', agent.id)).status).toBe(200);
    expect(test.melious.transcriptions[0]?.form.get('prompt')).toBe(
      'Ada Lovelace to Planner through Ismou Workspace.',
    );
  });

  it("refuses an agent of another account: its name is nobody else's to send", async () => {
    const { test, dictate } = setup();
    const bob = test.signedIn({ id: '5b1e8f0a-2c3d-4e5f-8a9b-0c1d2e3f4a5b', name: 'Bob Martin' });
    const agent = (await (
      await test.call('POST', ARTEMIS_API_PATHS.agents, bob, {
        name: 'Private',
        color: 'blue',
        form: 'round',
      })
    ).json()) as { id: string };

    expect((await dictate(recording(), 'en', agent.id)).status).toBe(404);
    expect(test.melious.transcriptions).toHaveLength(0);
  });

  it('uses the default language for invalid locales and rejects missing or oversized recordings', async () => {
    const { test, dictate } = setup();

    await dictate(recording(), 'klingon');
    expect(test.melious.transcriptions[0]?.form.get('language')).toBe('en');
    expect((await dictate(undefined)).status).toBe(400);
    expect((await dictate(recording(''))).status).toBe(400);
    expect((await dictate(recording('a'.repeat(MAX_DICTATION_BYTES + 1)))).status).toBe(413);
  });

  it('requires a Melious key and surfaces provider refusal', async () => {
    expect((await setup(false).dictate(recording())).status).toBe(503);

    const { test, dictate } = setup();
    test.melious.refusesTranscription = true;
    const refused = await dictate(recording());
    expect(refused.status).toBe(502);
    expect(await refused.text()).toContain("Melious refused Artemis's key");
  });
});
