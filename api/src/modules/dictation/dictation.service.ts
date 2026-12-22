import type { Transcription, TranscriptionSession } from '@ismou-workspace/artemis-contracts';
import { HTTPException } from 'hono/http-exception';
import type { MeliousGateway } from '../melious/melious.gateway';
import type { OpenAiGateway } from '../openai/openai.gateway';
import type { ServiceSettingsService } from '../settings/service-settings.service';

export interface DictationServiceOptions {
  melious: Pick<MeliousGateway, 'transcribe'>;
  openai: Pick<OpenAiGateway, 'transcriptionSecret'>;
  settings: Pick<ServiceSettingsService, 'providerFor' | 'get'>;
}

/** Who dictates: the account's name, as the speaker is called. */
export interface Speaker {
  name: string;
}

/** The prompt the transcription is given: the names in it come out as written, the product's too. */
function dictationPrompt(name: string): string {
  return `${name} to Artemis through Ismou Workspace.`;
}

/**
 * Dictation: what people say to Artemis, written by the provider administrators chose. OpenAI
 * writes it as it is spoken (the client talks to it, with a secret given here); Melious once it is
 * recorded (Whisper). Both detect the language, with a prompt naming the speaker and Artemis.
 */
export function createDictationService({ melious, openai, settings }: DictationServiceOptions) {
  /** The key of dictation's provider; a 503 when dictation is done otherwise. */
  function keyOf(provider: 'melious' | 'openai'): string {
    if (settings.providerFor('dictation') !== provider) {
      throw new HTTPException(503, {
        message: 'Artemis does not take dictation this way: its settings say which provider does.',
      });
    }
    return settings.get(provider).key;
  }

  return {
    /** The text of a recording (Melious). */
    async transcribe(audio: File, speaker: Speaker): Promise<Transcription> {
      const key = keyOf('melious');
      return { text: await melious.transcribe(key, audio, dictationPrompt(speaker.name)) };
    },

    /** A live transcription to open (OpenAI). */
    async session(speaker: Speaker): Promise<TranscriptionSession> {
      return openai.transcriptionSecret(keyOf('openai'), dictationPrompt(speaker.name));
    },
  };
}

export type DictationService = ReturnType<typeof createDictationService>;
