import { fetchJson, uploadForm } from '@ismou-workspace/app-client';
import { ARTEMIS_API_PATHS, TranscriptionSchema, TranscriptionSessionSchema } from '../index.ts';
import { appendFile, type UploadBody } from './upload-body.ts';

/** What the person said in a recording, as text, its language detected by the transcription. */
export async function transcribe(audio: UploadBody): Promise<string> {
  const form = new FormData();
  appendFile(form, 'audio', audio);
  const { text } = await uploadForm(ARTEMIS_API_PATHS.transcriptions, TranscriptionSchema, form);
  return text;
}

/** A secret opening a live transcription (`openLiveTranscription`). */
export function createTranscriptionSession(signal?: AbortSignal) {
  return fetchJson(ARTEMIS_API_PATHS.transcriptionSessions, TranscriptionSessionSchema, {
    method: 'POST',
    signal,
  });
}
