import type { Locale } from '@ismou-workspace/contracts';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';

export const MELIOUS_API_URL = 'https://api.melious.ai';

/** Melious's default transcription model, used when no model is specified. */
const TRANSCRIPTION_MODEL = 'whisper-large-v3';

const TRANSCRIPTION_TIMEOUT_MS = 60_000;

const ToolDefinitionSchema = z.object({
  slug: z.string().min(1),
  type: z.literal('function'),
  function: z.object({
    name: z.string().min(1),
    description: z.string(),
    parameters: z.record(z.string(), z.unknown()),
  }),
});

const ToolListSchema = z.object({ data: z.array(ToolDefinitionSchema) });

const ToolExecutionSchema = z.object({
  success: z.boolean(),
  result: z.unknown().optional(),
  error: z.string().nullable().optional(),
});

const TranscriptionSchema = z.object({ text: z.string() });

const ErrorSchema = z.object({
  error: z.object({ message: z.string() }).optional(),
  message: z.string().optional(),
});

export interface MeliousToolDefinition {
  slug: string;
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface MeliousGatewayOptions {
  /** Outbound HTTP to Melious (tests). Defaults to the global `fetch`. */
  fetch?: typeof globalThis.fetch;
}

async function errorMessage(response: Response): Promise<string | undefined> {
  const parsed = ErrorSchema.safeParse(await response.json().catch(() => undefined));
  if (!parsed.success) return undefined;
  return parsed.data.error?.message ?? parsed.data.message;
}

function refused(response: Response, action: string, reason?: string): HTTPException {
  if (response.status === 401 || response.status === 403) {
    return new HTTPException(502, {
      message: "Melious refused Artemis's key: an administrator checks it in Artemis's settings.",
    });
  }
  return new HTTPException(502, {
    message: `Melious could not ${action} (status ${response.status})${reason ? `: ${reason}` : '.'}`,
  });
}

/** Melious's hosted tools and audio transcription, reached with the Melious service key. */
export function createMeliousGateway({ fetch = globalThis.fetch }: MeliousGatewayOptions = {}) {
  return {
    /** The hosted tools Artemis offers the model, with the Melious function names and slugs. */
    async tools(apiKey: string, signal?: AbortSignal): Promise<MeliousToolDefinition[]> {
      const response = await fetch(`${MELIOUS_API_URL}/v1/tools/openai`, {
        headers: { authorization: `Bearer ${apiKey}` },
        signal,
      });
      if (!response.ok) {
        throw refused(response, 'list its hosted tools', await errorMessage(response));
      }
      const parsed = ToolListSchema.safeParse(await response.json().catch(() => undefined));
      if (!parsed.success)
        throw new HTTPException(502, { message: 'Melious answered unexpectedly.' });
      return parsed.data.data.map(({ slug, function: definition }) => ({
        slug,
        name: definition.name,
        description: definition.description,
        parameters: definition.parameters,
      }));
    },

    /** Runs one of Melious's hosted tools, returning its result without hiding tool failures. */
    async executeTool(
      apiKey: string,
      slug: string,
      parameters: Record<string, unknown>,
      signal?: AbortSignal,
    ): Promise<{ success: boolean; result: unknown; error: string | null }> {
      const response = await fetch(
        `${MELIOUS_API_URL}/v1/tools/${encodeURIComponent(slug)}/execute`,
        {
          method: 'POST',
          headers: {
            authorization: `Bearer ${apiKey}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({ parameters }),
          signal,
        },
      );
      if (!response.ok) {
        throw refused(response, `run the ${slug} tool`, await errorMessage(response));
      }
      const parsed = ToolExecutionSchema.safeParse(await response.json().catch(() => undefined));
      if (!parsed.success)
        throw new HTTPException(502, { message: 'Melious answered unexpectedly.' });
      return {
        success: parsed.data.success,
        result: parsed.data.result ?? null,
        error: parsed.data.error ?? null,
      };
    },

    /** Speech converted to text by Melious, in the browser's selected language, `prompt` naming what it says. */
    async transcribe(
      apiKey: string,
      audio: File,
      language: Locale,
      prompt: string,
    ): Promise<string> {
      const body = new FormData();
      body.set('file', audio, audio.name);
      body.set('model', TRANSCRIPTION_MODEL);
      body.set('language', language);
      body.set('prompt', prompt);
      const response = await fetch(`${MELIOUS_API_URL}/v1/audio/transcriptions`, {
        method: 'POST',
        headers: { authorization: `Bearer ${apiKey}` },
        body,
        signal: AbortSignal.timeout(TRANSCRIPTION_TIMEOUT_MS),
      });
      if (!response.ok) {
        throw refused(response, 'transcribe the recording', await errorMessage(response));
      }
      const parsed = TranscriptionSchema.safeParse(await response.json().catch(() => undefined));
      if (!parsed.success)
        throw new HTTPException(502, { message: 'Melious answered unexpectedly.' });
      return parsed.data.text.trim();
    },
  };
}

export type MeliousGateway = ReturnType<typeof createMeliousGateway>;
