import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

const API_URL = 'https://api.openai.com/v1';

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

/** OpenAI's model writing speech as it is spoken. */
export const TRANSCRIPTION_MODEL = 'gpt-live-transcribe';

/** A transcription's secret is used at once: it lasts no longer. */
const SECRET_SECONDS = 60;

const SECRET_TIMEOUT_MS = 10_000;

const SecretResponseSchema = z.object({
  value: z.string().min(1),
  expires_at: z.number().int(),
});

/** Drawing takes up to a minute or two. */
const IMAGE_TIMEOUT_MS = 180_000;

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

/** OpenAI refused a request: why, for people. */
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

/** OpenAI: the pictures Artemis draws or edits with GPT Image, and live transcription. */
export function createOpenAiGateway({ fetch = globalThis.fetch }: OpenAiGatewayOptions = {}) {
  return {
    /**
     * A short-lived secret with which a client opens one live transcription itself, its session
     * set here: the key never leaves the server. `prompt` names what is said.
     */
    async transcriptionSecret(
      apiKey: string,
      prompt: string,
    ): Promise<{ secret: string; expiresAt: number }> {
      const response = await fetch(`${API_URL}/realtime/client_secrets`, {
        method: 'POST',
        headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
        signal: AbortSignal.timeout(SECRET_TIMEOUT_MS),
        body: JSON.stringify({
          expires_after: { anchor: 'created_at', seconds: SECRET_SECONDS },
          session: {
            type: 'transcription',
            audio: {
              input: {
                format: { type: 'audio/pcm', rate: 24_000 },
                transcription: { model: TRANSCRIPTION_MODEL, prompt },
                turn_detection: null,
              },
            },
          },
        }),
      });
      if (!response.ok) throw await refused(response, 'start the transcription');
      const parsed = SecretResponseSchema.safeParse(await response.json().catch(() => undefined));
      if (!parsed.success) {
        throw new HTTPException(502, { message: 'OpenAI answered unexpectedly.' });
      }
      return { secret: parsed.data.value, expiresAt: parsed.data.expires_at };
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
