import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

/** Groq's speech to text, as OpenAI's transcription endpoint. */
const TRANSCRIPTION_URL = 'https://api.groq.com/openai/v1/audio/transcriptions';

/** Whisper Large v3: the most accurate of Groq's speech models. */
export const TRANSCRIPTION_MODEL = 'whisper-large-v3';

const REQUEST_TIMEOUT_MS = 60_000;

const TranscriptionResponseSchema = z.object({ text: z.string() });

export interface GroqGatewayOptions {
  /** Outbound HTTP to Groq (tests). Defaults to the global `fetch`. */
  fetch?: typeof globalThis.fetch;
}

/** Groq: what people dictate, turned into text by Whisper. */
export function createGroqGateway({ fetch = globalThis.fetch }: GroqGatewayOptions = {}) {
  return {
    /**
     * The text of a recording. `prompt` tells Whisper who speaks and of what, in the language
     * spoken: names and words it would not know come out right.
     */
    async transcribe(apiKey: string, audio: File, prompt: string): Promise<string> {
      const body = new FormData();
      // Its name's extension tells Groq the recording's format.
      body.set('file', audio, audio.name);
      body.set('model', TRANSCRIPTION_MODEL);
      body.set('prompt', prompt);
      body.set('temperature', '0');
      body.set('response_format', 'json');
      const response = await fetch(TRANSCRIPTION_URL, {
        method: 'POST',
        headers: { authorization: `Bearer ${apiKey}` },
        body,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (response.status === 401 || response.status === 403) {
        throw new HTTPException(502, {
          message: "Groq refused Artemis's key: an administrator checks it in the settings.",
        });
      }
      if (!response.ok) {
        throw new HTTPException(502, {
          message: `Groq could not transcribe the recording (status ${response.status}).`,
        });
      }
      const parsed = TranscriptionResponseSchema.safeParse(
        await response.json().catch(() => undefined),
      );
      if (!parsed.success) throw new HTTPException(502, { message: 'Groq answered unexpectedly.' });
      return parsed.data.text.trim();
    },
  };
}

export type GroqGateway = ReturnType<typeof createGroqGateway>;
