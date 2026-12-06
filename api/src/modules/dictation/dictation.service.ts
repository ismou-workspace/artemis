import type { Transcription } from '@ismou-workspace/artemis-contracts';
import type { Locale } from '@ismou-workspace/contracts';
import { HTTPException } from 'hono/http-exception';
import type { OpenAiGateway } from '../openai/openai.gateway';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import type { GroqGateway } from './groq.gateway';

/**
 * What the speech model is told before it hears the recording, in the language of the page: who
 * speaks, to whom, where. It spells their names right, and writes as the sentence does
 * (punctuated).
 */
const PROMPTS: Readonly<Record<Locale, (name: string) => string>> = {
  en: (name) => `${name} is talking with Artemis, the assistant of their Ismou Workspace.`,
  fr: (name) => `${name} parle avec Artemis, l’assistant de son Ismou Workspace.`,
};

export interface DictationServiceOptions {
  groq: Pick<GroqGateway, 'transcribe'>;
  openai: Pick<OpenAiGateway, 'transcribe'>;
  settings: Pick<ServiceSettingsService, 'find'>;
}

/**
 * Dictation: what people say to Artemis, as text to send. Groq's Whisper Large v3 writes it down
 * when Groq is set; OpenAI's GPT-Transcribe otherwise.
 */
export function createDictationService({ groq, openai, settings }: DictationServiceOptions) {
  return {
    /** The text of a recording of `speaker`; a 503 until an administrator set Groq or OpenAI. */
    async transcribe(
      audio: File,
      speaker: { name: string; locale: Locale },
    ): Promise<Transcription> {
      const prompt = PROMPTS[speaker.locale](speaker.name);
      const viaGroq = settings.find('groq');
      if (viaGroq) return { text: await groq.transcribe(viaGroq.key, audio, prompt) };
      const viaOpenAi = settings.find('openai');
      if (viaOpenAi) return { text: await openai.transcribe(viaOpenAi.key, audio, prompt) };
      throw new HTTPException(503, {
        message:
          'Artemis has no Groq or OpenAI key yet: an administrator sets one in its settings.',
      });
    },
  };
}

export type DictationService = ReturnType<typeof createDictationService>;
