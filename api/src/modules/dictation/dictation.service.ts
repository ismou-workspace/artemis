import type { Transcription } from '@ismou-workspace/artemis-contracts';
import type { Locale } from '@ismou-workspace/contracts';
import { HTTPException } from 'hono/http-exception';
import type { MeliousGateway } from '../melious/melious.gateway';
import type { ServiceSettingsService } from '../settings/service-settings.service';

export interface DictationServiceOptions {
  melious: Pick<MeliousGateway, 'transcribe'>;
  settings: Pick<ServiceSettingsService, 'find'>;
}

/**
 * Dictation: what people say to Artemis, transcribed by Melious in the page's language.
 */
export function createDictationService({ melious, settings }: DictationServiceOptions) {
  return {
    /** The text of a recording; a 503 until an administrator set Melious. */
    async transcribe(
      audio: File,
      speaker: { locale: Locale },
    ): Promise<Transcription> {
      const meliousKey = settings.find('melious');
      if (meliousKey)
        return { text: await melious.transcribe(meliousKey.key, audio, speaker.locale) };
      throw new HTTPException(503, {
        message: 'Artemis has no Melious key yet: an administrator sets one in its settings.',
      });
    },
  };
}

export type DictationService = ReturnType<typeof createDictationService>;
