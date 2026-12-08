import { uploadForm } from '@ismou-workspace/app-client';
import type { Locale } from '@ismou-workspace/contracts';
import { ARTEMIS_API_PATHS, TranscriptionSchema } from '../index.ts';
import { appendFile, type UploadBody } from './upload-body.ts';

/** What the person said in a recording, as text; `locale`, the language they speak. */
export async function transcribe(audio: UploadBody, locale: Locale): Promise<string> {
  const form = new FormData();
  appendFile(form, 'audio', audio);
  form.append('locale', locale);
  const { text } = await uploadForm(ARTEMIS_API_PATHS.transcriptions, TranscriptionSchema, form);
  return text;
}
