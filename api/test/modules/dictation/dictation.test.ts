import {
  ARTEMIS_API_PATHS,
  MAX_DICTATION_BYTES,
  type Transcription,
  type TranscriptionSession,
} from '@ismou-workspace/artemis-contracts';
import { describe, expect, it } from 'vitest';
import { createArtemisTest, PUBLIC_URL } from '../../support/artemis-test-app';

/** A recording, as the browser's recorder makes it. */
const recording = (bytes = 'voice') => new File([bytes], 'dictation.webm', { type: 'audio/webm' });

function setup(melious = true, openai = false) {
  const test = createArtemisTest({ services: { melious, openai } });
  const ada = test.signedIn();
  const dictate = (audio: File | undefined) => {
    const form = new FormData();
    if (audio) form.set('audio', audio);
    return test.app.request(ARTEMIS_API_PATHS.transcriptions, {
      method: 'POST',
      headers: { cookie: ada, origin: PUBLIC_URL },
      body: form,
    });
  };
  const open = () =>
    test.app.request(ARTEMIS_API_PATHS.transcriptionSessions, {
      method: 'POST',
      headers: { cookie: ada, origin: PUBLIC_URL },
    });
  return { test, dictate, open };
}

describe('dictation', () => {
  it('transcribes through Melious, its language left to Whisper, with a prompt naming Artemis', async () => {
    const { test, dictate } = setup();

    const response = await dictate(recording());
    expect(response.status).toBe(200);
    expect((await response.json()) as Transcription).toEqual({ text: 'Hello Artemis.' });

    const [sent] = test.melious.transcriptions;
    expect(sent?.authorization).toBe('Bearer melious-test-key-1234');
    expect(sent?.form.get('model')).toBe('whisper-large-v3');
    expect(sent?.form.has('language')).toBe(false);
    expect(sent?.form.get('prompt')).toBe('Ada Lovelace to Artemis through Ismou Workspace.');
    expect((sent?.form.get('file') as File | undefined)?.name).toBe('dictation.webm');
  });

  it('opens a live transcription with OpenAI, the key kept by the server', async () => {
    const { test, open, dictate } = setup(true, true);

    const response = await open();
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect((await response.json()) as TranscriptionSession).toEqual({
      secret: 'ek_test',
      expiresAt: 1_900_000_000,
    });
    const [sent] = test.openai.requests;
    expect(sent?.authorization).toBe('Bearer sk-openai-test-key-7890');
    expect((sent as { body: { session: unknown } }).body.session).toMatchObject({
      type: 'transcription',
      audio: { input: { transcription: { model: 'gpt-live-transcribe' } } },
    });
    // OpenAI dictates: a recording isn't taken.
    expect((await dictate(recording())).status).toBe(503);
  });

  it('records for Melious when OpenAI has no key', async () => {
    expect((await setup().open()).status).toBe(503);
  });

  it('rejects missing or oversized recordings', async () => {
    const { dictate } = setup();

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
