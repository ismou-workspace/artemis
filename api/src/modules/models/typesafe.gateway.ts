import { z } from 'zod';

const TYPESAFE_URL = 'https://api.typesafe.ai/v1/systemone';

/** A decision is quick: past this, the answer goes on without it. */
const REQUEST_TIMEOUT_MS = 5_000;

const DecisionSchema = z.object({
  answers: z.object({ reasoning: z.object({ choice: z.string() }) }),
});

export interface TypeSafeGatewayOptions {
  /** Outbound HTTP to TypeSafe AI (tests). Defaults to the global `fetch`. */
  fetch?: typeof globalThis.fetch;
}

/** TypeSafe AI (https://typesafe.ai): its decision model, Jev, picks one of the choices given. */
export function createTypeSafeGateway({ fetch = globalThis.fetch }: TypeSafeGatewayOptions = {}) {
  return {
    /** The reasoning effort to answer `state` with, among `choices`. */
    async chooseReasoning(
      apiKey: string,
      state: string,
      choices: readonly string[],
      signal: AbortSignal,
    ): Promise<string> {
      const response = await fetch(TYPESAFE_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model: 'jev-latest',
          state,
          questions: {
            reasoning: {
              type: 'choice',
              instructions: 'Which llm reasoning effort should be used to answer the state ?',
              criteria: Object.fromEntries(choices.map((choice) => [choice, choice])),
            },
          },
        }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]),
      });
      if (!response.ok) throw new Error(`TypeSafe AI did not answer (status ${response.status}).`);
      return DecisionSchema.parse(await response.json()).answers.reasoning.choice;
    },
  };
}

export type TypeSafeGateway = ReturnType<typeof createTypeSafeGateway>;
