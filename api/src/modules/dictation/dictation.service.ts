import type { Transcription } from '@ismou-workspace/artemis-contracts';
import { HTTPException } from 'hono/http-exception';
import type { MeliousGateway } from '../melious/melious.gateway';
import type { ServiceSettingsService } from '../settings/service-settings.service';

export interface DictationServiceOptions {
  melious: Pick<MeliousGateway, 'transcribe'>;
  settings: Pick<ServiceSettingsService, 'find'>;
}

/** Who dictates: the account's name, as the speaker is called. */
export interface Speaker {
  name: string;
}

/** The prompt Whisper is given: the names in it come out as written, the product's too. */
function dictationPrompt(name: string): string {
  return `${name} to Artemis through Ismou Workspace.`;
}

/**
 * Dictation: what people say to Artemis, transcribed by Melious (Whisper detects the language),
 * with a prompt naming the speaker and Artemis.
 */
export function createDictationService({ melious, settings }: DictationServiceOptions) {
  return {
    /** The text of a recording; a 503 until an administrator set Melious. */
    async transcribe(audio: File, speaker: Speaker): Promise<Transcription> {
      const meliousKey = settings.find('melious');
      if (!meliousKey) {
        throw new HTTPException(503, {
          message: 'Artemis has no Melious key yet: an administrator sets one in its settings.',
        });
      }
      const prompt = dictationPrompt(speaker.name);
      return {
        text: await melious.transcribe(meliousKey.key, audio, prompt),
      };
    },
  };
}

export type DictationService = ReturnType<typeof createDictationService>;
