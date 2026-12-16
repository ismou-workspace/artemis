import { uploadForm } from '@ismou-workspace/app-client';
import { ARTEMIS_API_PATHS, TranscriptionSchema } from '../index.ts';
import { appendFile, type UploadBody } from './upload-body.ts';

/**
 * What the person said in a recording, as text, its language detected by the transcription; `agentId`,
 * the agent the message is for (none for Artemis itself), which names it to the transcription.
 */
export async function transcribe(audio: UploadBody, agentId?: string): Promise<string> {
  const form = new FormData();
  appendFile(form, 'audio', audio);
  if (agentId) form.append('agentId', agentId);
  const { text } = await uploadForm(ARTEMIS_API_PATHS.transcriptions, TranscriptionSchema, form);
  return text;
}
