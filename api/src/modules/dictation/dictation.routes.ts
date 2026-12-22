import type { Platform } from '@ismou-workspace/app-server';
import {
  ARTEMIS_API_PATHS,
  MAX_DICTATION_BYTES,
  type Transcription,
  type TranscriptionSession,
} from '@ismou-workspace/artemis-contracts';
import { limitUploadSize, uploadTooLarge } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { DictationService } from './dictation.service';

export interface DictationRoutesOptions {
  dictationService: DictationService;
  requirePermissions: Platform['requirePermissions'];
}

/** What people dictate, turned into text for them to send. */
export function createDictationRoutes({
  dictationService,
  requirePermissions,
}: DictationRoutesOptions) {
  const speakerOf = ({ name, email }: { name: string; email: string }) => ({
    name: name || email,
  });
  return new Hono()
    .post(ARTEMIS_API_PATHS.transcriptionSessions, requirePermissions(), async (context) => {
      context.header('Cache-Control', 'no-store');
      const session = await dictationService.session(speakerOf(context.get('current').account));
      return context.json(session satisfies TranscriptionSession);
    })
    .post(
      ARTEMIS_API_PATHS.transcriptions,
      requirePermissions(),
      limitUploadSize(MAX_DICTATION_BYTES),
      async (context) => {
        const form = await context.req.formData().catch(() => undefined);
        const audio = form?.get('audio');
        if (!(audio instanceof File) || audio.size === 0) {
          throw new HTTPException(400, {
            message: 'Expected a form with the recording as `audio`.',
          });
        }
        // The body's limit leaves room for the form around the recording: the recording is checked here.
        if (audio.size > MAX_DICTATION_BYTES) throw uploadTooLarge(MAX_DICTATION_BYTES);
        const transcription = await dictationService.transcribe(
          audio,
          speakerOf(context.get('current').account),
        );
        return context.json(transcription satisfies Transcription);
      },
    );
}
