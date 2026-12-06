import type { Transcription } from '@ismou-workspace/artemis-contracts';
import type { Locale } from '@ismou-workspace/contracts';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import type { GroqGateway } from './groq.gateway';

/**
 * What Whisper is told before it hears the recording, in the language of the page: who speaks,
 * to whom, where. It spells their names right, and writes as the sentence does (punctuated).
 */
const PROMPTS: Readonly<Record<Locale, (name: string) => string>> = {
  en: (name) => `${name} is talking with Artemis, the assistant of their Ismou Workspace.`,
  fr: (name) => `${name} parle avec Artemis, l’assistant de son Ismou Workspace.`,
};

export interface DictationServiceOptions {
  groq: GroqGateway;
  settings: Pick<ServiceSettingsService, 'get'>;
}

/** Dictation: what people say to Artemis, as text to send (Groq's Whisper Large v3). */
export function createDictationService({ groq, settings }: DictationServiceOptions) {
  return {
    /** The text of a recording of `speaker`; a 503 until an administrator set Groq. */
    async transcribe(
      audio: File,
      speaker: { name: string; locale: Locale },
    ): Promise<Transcription> {
      const { key } = settings.get('groq');
      const text = await groq.transcribe(key, audio, PROMPTS[speaker.locale](speaker.name));
      return { text };
    },
  };
}

export type DictationService = ReturnType<typeof createDictationService>;
