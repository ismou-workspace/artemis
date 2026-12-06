import { type EffortLevel, EffortLevelSchema } from '@ismou-workspace/artemis-contracts';
import { z } from 'zod';

/** Jev, TypeSafe AI's decision model: one typed answer to a question about a state. */
const JEV_URL = 'https://api.typesafe.ai/v1/systemone';
const JEV_MODEL = 'jev-latest';

/** Jev answers in well under a second: an answer slower than this isn't waited for. */
const REQUEST_TIMEOUT_MS = 10_000;

/** The question Jev answers for each answer: the same every time, so it is code, not a prompt. */
const EFFORT_QUESTION = {
  type: 'choice',
  instructions: 'Which reasoning effort to answer the user?',
  criteria: {
    low: 'Quick replies',
    medium: 'Everyday tasks',
    high: 'Complex works',
  },
} as const;

const JevAnswerSchema = z.object({
  answers: z.object({
    reasoning_effort: z.object({ type: z.literal('choice'), choice: EffortLevelSchema }),
  }),
});

/** One message of the conversation, as Jev reads it. */
export interface JevMessage {
  role: 'user' | 'assistant';
  text: string;
  /** The names of the files the person attached: their contents are never sent. */
  files?: string[];
}

export interface TypesafeClientOptions {
  /** Outbound HTTP to TypeSafe (tests). Defaults to the global `fetch`. */
  fetch?: typeof globalThis.fetch;
}

/** TypeSafe AI, with the key administrators set: Jev picks the effort of Auto answers. */
export function createTypesafeClient({ fetch = globalThis.fetch }: TypesafeClientOptions = {}) {
  return {
    /** The effort the conversation's next answer needs; throws when Jev gave none. */
    async decideEffort(apiKey: string, transcript: readonly JevMessage[]): Promise<EffortLevel> {
      const response = await fetch(JEV_URL, {
        method: 'POST',
        headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          model: JEV_MODEL,
          state: { transcript },
          questions: { reasoning_effort: EFFORT_QUESTION },
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`Jev answered with status ${response.status}.`);
      const parsed = JevAnswerSchema.safeParse(await response.json().catch(() => undefined));
      if (!parsed.success) throw new Error('Jev gave no effort.');
      return parsed.data.answers.reasoning_effort.choice;
    },
  };
}

export type TypesafeClient = ReturnType<typeof createTypesafeClient>;
