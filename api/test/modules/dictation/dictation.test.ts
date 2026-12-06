import {
  ARTEMIS_API_PATHS,
  MAX_DICTATION_BYTES,
  type Transcription,
} from '@ismou-workspace/artemis-contracts';
import { describe, expect, it } from 'vitest';
import { createArtemisTest, PUBLIC_URL } from '../../support/artemis-test-app';

/** A recording, as the browser's recorder makes it. */
const recording = (bytes = 'voice') => new File([bytes], 'dictation.webm', { type: 'audio/webm' });

/** Artemis with Groq (or OpenAI), and a dictation of the signed-in account. */
function setup({ groq = true, openai = false } = {}) {
  const test = createArtemisTest({ services: { anthropic: true, groq, openai } });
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
  it("turns a recording into text with Whisper, told who speaks, in the page's language", async () => {
    const { test, dictate } = setup();

    const response = await dictate(recording(), 'fr');
    expect(response.status).toBe(200);
    expect((await response.json()) as Transcription).toEqual({ text: 'Hello Artemis.' });

    const [sent] = test.groq.requests;
    expect(sent?.authorization).toBe('Bearer gsk-test-key-3456');
    expect(sent?.form.get('model')).toBe('whisper-large-v3');
    expect(sent?.form.get('prompt')).toBe(
      'Ada Lovelace parle avec Artemis, l’assistant de son Ismou Workspace.',
    );
    expect((sent?.form.get('file') as File | undefined)?.name).toBe('dictation.webm');

    await dictate(recording(), 'klingon');
    expect(test.groq.requests[1]?.form.get('prompt')).toBe(
      'Ada Lovelace is talking with Artemis, the assistant of their Ismou Workspace.',
    );
  });

  it('needs a recording, not too long', async () => {
    const { dictate } = setup();

    expect((await dictate(undefined)).status).toBe(400);
    expect((await dictate(recording(''))).status).toBe(400);
    expect((await dictate(recording('a'.repeat(MAX_DICTATION_BYTES + 1)))).status).toBe(413);
  });

  it("turns it into text with OpenAI's GPT-Transcribe when Groq isn't set", async () => {
    const { test, dictate } = setup({ groq: false, openai: true });

    const response = await dictate(recording(), 'fr');
    expect((await response.json()) as Transcription).toEqual({ text: 'Bonjour Artemis.' });
    const [sent] = test.openai.requests;
    expect(sent?.url).toBe('https://api.openai.com/v1/audio/transcriptions');
    expect(sent?.authorization).toBe('Bearer sk-openai-test-key-7890');
    const form = sent?.body as FormData;
    expect(form.get('model')).toBe('gpt-transcribe');
    expect(form.get('prompt')).toBe(
      'Ada Lovelace parle avec Artemis, l’assistant de son Ismou Workspace.',
    );

    // Groq, set too, comes first.
    const both = setup({ groq: true, openai: true });
    await both.dictate(recording());
    expect(both.test.groq.requests).toHaveLength(1);
    expect(both.test.openai.requests).toHaveLength(0);

    test.openai.refuses = true;
    const refused = await dictate(recording());
    expect(refused.status).toBe(502);
    expect(await refused.text()).toContain("OpenAI refused Artemis's key");
  });

  it('needs Groq or OpenAI set up, and says when Groq refuses its key', async () => {
    expect((await setup({ groq: false }).dictate(recording())).status).toBe(503);

    const { test, dictate } = setup();
    test.groq.refuses = true;
    const refused = await dictate(recording());
    expect(refused.status).toBe(502);
    expect(await refused.text()).toContain("Groq refused Artemis's key");
  });
});
