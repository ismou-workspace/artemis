import type { Platform } from '@ismou-workspace/app-server';
import {
  ARTEMIS_API_PATHS,
  MAX_DICTATION_BYTES,
  type Transcription,
} from '@ismou-workspace/artemis-contracts';
import { DEFAULT_LOCALE, isLocale } from '@ismou-workspace/contracts';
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
  return new Hono().post(
    ARTEMIS_API_PATHS.transcriptions,
    requirePermissions(),
    limitUploadSize(MAX_DICTATION_BYTES),
    async (context) => {
      const form = await context.req.formData().catch(() => undefined);
      const audio = form?.get('audio');
      if (!(audio instanceof File) || audio.size === 0) {
        throw new HTTPException(400, { message: 'Expected a form with the recording as `audio`.' });
      }
      // The body's limit leaves room for the form around the recording: the recording is checked here.
      if (audio.size > MAX_DICTATION_BYTES) throw uploadTooLarge(MAX_DICTATION_BYTES);
      const locale = form?.get('locale');
      const agentId = form?.get('agentId');
      const { account } = context.get('current');
      const transcription = await dictationService.transcribe(audio, {
        accountId: account.id,
        name: account.name || account.email,
        locale: typeof locale === 'string' && isLocale(locale) ? locale : DEFAULT_LOCALE,
        agentId: typeof agentId === 'string' && agentId !== '' ? agentId : undefined,
      });
      return context.json(transcription satisfies Transcription);
    },
  );
}
