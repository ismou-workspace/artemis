import { ARTEMIS_API_PATHS, TranscriptionSchema } from '@ismou-workspace/artemis-contracts';
import type { Locale } from '@ismou-workspace/contracts';
import { uploadForm } from '@ismou-workspace/web-kit';

/** What the person said in a recording, as text; `locale`, the language of the page. */
export async function transcribe(audio: File, locale: Locale): Promise<string> {
  const form = new FormData();
  form.set('audio', audio);
  form.set('locale', locale);
  const { text } = await uploadForm(ARTEMIS_API_PATHS.transcriptions, TranscriptionSchema, form);
  return text;
}
