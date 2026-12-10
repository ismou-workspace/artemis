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
  const dictate = (audio: File | undefined, locale?: string) => {
    const form = new FormData();
    if (audio) form.set('audio', audio);
    if (locale) form.set('locale', locale);
    return test.app.request(ARTEMIS_API_PATHS.transcriptions, {
      method: 'POST',
      headers: { cookie: ada, origin: PUBLIC_URL },
      body: form,
    });
  };
  return { test, dictate };
}

describe('dictation', () => {
  it('transcribes through Melious, with the selected language and no speaker prompt', async () => {
    const { test, dictate } = setup();

    const response = await dictate(recording(), 'fr');
    expect(response.status).toBe(200);
    expect((await response.json()) as Transcription).toEqual({ text: 'Hello Artemis.' });

    const [sent] = test.melious.transcriptions;
    expect(sent?.authorization).toBe('Bearer melious-test-key-1234');
    expect(sent?.form.get('model')).toBe('whisper-large-v3-turbo');
    expect(sent?.form.get('language')).toBe('fr');
    expect(sent?.form.has('prompt')).toBe(false);
    expect((sent?.form.get('file') as File | undefined)?.name).toBe('dictation.webm');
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
