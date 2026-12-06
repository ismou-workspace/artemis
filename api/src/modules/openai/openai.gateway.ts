import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

const API_URL = 'https://api.openai.com/v1';

/** GPT-Transcribe: OpenAI's recommended model for recorded speech, in its own language. */
export const TRANSCRIPTION_MODEL = 'gpt-transcribe';

/** GPT-Image 2.6 Flare: OpenAI's pictures drawn and edited for quick iterations. */
export const IMAGE_MODEL = 'gpt-image-2.6-flare';

/** The sizes every GPT Image model draws, `auto` letting it choose from the prompt. */
export const IMAGE_SIZES = ['auto', '1024x1024', '1536x1024', '1024x1536'] as const;

export type ImageSize = (typeof IMAGE_SIZES)[number];

export const IMAGE_QUALITIES = ['auto', 'low', 'medium', 'high'] as const;

export type ImageQuality = (typeof IMAGE_QUALITIES)[number];

/** The pictures GPT Image starts from, when it edits: PNG, JPEG or WebP. */
export const IMAGE_SOURCE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;

/** The most pictures one edit starts from. */
export const MAX_IMAGE_SOURCES = 16;

const TRANSCRIPTION_TIMEOUT_MS = 60_000;

/** Drawing takes up to a minute or two. */
const IMAGE_TIMEOUT_MS = 180_000;

const TranscriptionResponseSchema = z.object({ text: z.string() });

const ImageResponseSchema = z.object({
  data: z.array(z.object({ b64_json: z.string().min(1) })).min(1),
});

const ErrorResponseSchema = z.object({ error: z.object({ message: z.string() }) });

/** A picture GPT Image starts from. */
export interface ImageSource {
  name: string;
  contentType: string;
  content: Uint8Array;
}

/** A picture to draw: from the prompt alone, or from `sources`, edited. */
export interface ImageRequest {
  prompt: string;
  size: ImageSize;
  quality: ImageQuality;
  sources: readonly ImageSource[];
}

export interface OpenAiGatewayOptions {
  /** Outbound HTTP to OpenAI (tests). Defaults to the global `fetch`. */
  fetch?: typeof globalThis.fetch;
}

/** What OpenAI said went wrong, when it said it. */
async function reasonOf(response: Response): Promise<string | undefined> {
  const parsed = ErrorResponseSchema.safeParse(await response.json().catch(() => undefined));
  return parsed.success ? parsed.data.error.message : undefined;
}

/** OpenAI refused a request: why, for people (dictation) or Claude (a picture). */
async function refused(response: Response, what: string): Promise<HTTPException> {
  if (response.status === 401 || response.status === 403) {
    return new HTTPException(502, {
      message: "OpenAI refused Artemis's key: an administrator checks it in the settings.",
    });
  }
  const reason = await reasonOf(response);
  return new HTTPException(502, {
    message: `OpenAI could not ${what} (status ${response.status})${reason ? `: ${reason}` : '.'}`,
  });
}

/**
 * OpenAI: what people dictate, turned into text by GPT-Transcribe (when Groq isn't set), and the
 * pictures Claude asks GPT Image to draw or edit.
 */
export function createOpenAiGateway({ fetch = globalThis.fetch }: OpenAiGatewayOptions = {}) {
  return {
    /**
     * The text of a recording. `prompt` tells GPT-Transcribe who speaks and of what: names it
     * would not know come out right.
     */
    async transcribe(apiKey: string, audio: File, prompt: string): Promise<string> {
      const body = new FormData();
      // Its name's extension tells OpenAI the recording's format.
      body.set('file', audio, audio.name);
      body.set('model', TRANSCRIPTION_MODEL);
      body.set('prompt', prompt);
      const response = await fetch(`${API_URL}/audio/transcriptions`, {
        method: 'POST',
        headers: { authorization: `Bearer ${apiKey}` },
        body,
        signal: AbortSignal.timeout(TRANSCRIPTION_TIMEOUT_MS),
      });
      if (!response.ok) throw await refused(response, 'transcribe the recording');
      const parsed = TranscriptionResponseSchema.safeParse(
        await response.json().catch(() => undefined),
      );
      if (!parsed.success)
        throw new HTTPException(502, { message: 'OpenAI answered unexpectedly.' });
      return parsed.data.text.trim();
    },

    /**
     * A picture GPT Image draws, as PNG: from the prompt alone, or editing `sources` as the
     * prompt says. Its own judgment of what it draws is the most permissive it offers.
     */
    async drawImage(
      apiKey: string,
      { prompt, size, quality, sources }: ImageRequest,
      signal: AbortSignal,
    ): Promise<Uint8Array> {
      const options = {
        model: IMAGE_MODEL,
        prompt,
        size,
        quality,
        n: 1,
        output_format: 'png',
        moderation: 'low',
      };
      const init = {
        method: 'POST',
        signal: AbortSignal.any([signal, AbortSignal.timeout(IMAGE_TIMEOUT_MS)]),
      };
      let response: Response;
      if (sources.length === 0) {
        response = await fetch(`${API_URL}/images/generations`, {
          ...init,
          headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
          body: JSON.stringify(options),
        });
      } else {
        const body = new FormData();
        for (const [name, value] of Object.entries(options)) body.set(name, String(value));
        for (const source of sources) {
          const blob = new Blob([Buffer.from(source.content)], { type: source.contentType });
          body.append('image[]', blob, source.name);
        }
        response = await fetch(`${API_URL}/images/edits`, {
          ...init,
          headers: { authorization: `Bearer ${apiKey}` },
          body,
        });
      }
      if (!response.ok) throw await refused(response, 'draw the picture');
      const parsed = ImageResponseSchema.safeParse(await response.json().catch(() => undefined));
      const [image] = parsed.success ? parsed.data.data : [];
      if (!image) throw new HTTPException(502, { message: 'OpenAI answered unexpectedly.' });
      return new Uint8Array(Buffer.from(image.b64_json, 'base64'));
    },
  };
}

export type OpenAiGateway = ReturnType<typeof createOpenAiGateway>;
