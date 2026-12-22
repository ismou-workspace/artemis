import type { ReasoningLevel } from '@ismou-workspace/artemis-contracts';
import type { Logger } from '@ismou-workspace/server-kit';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import type { ModelCatalog } from './model-catalog';
import type { TypeSafeGateway } from './typesafe.gateway';

/** The most of a message the decision reads: its limit is in tokens, this stays well under it. */
const MAX_STATE_LENGTH = 24_000;

/** A long message by its start and its end, where what is asked usually is. */
function stateOf(text: string): string {
  if (text.length <= MAX_STATE_LENGTH) return text;
  const half = MAX_STATE_LENGTH / 2;
  return `${text.slice(0, half)}\n…\n${text.slice(-half)}`;
}

export interface ReasoningRouterOptions {
  models: Pick<ModelCatalog, 'resolve'>;
  settings: Pick<ServiceSettingsService, 'find'>;
  typesafe: TypeSafeGateway;
  logger: Logger;
}

/**
 * How hard a model left on automatic reasons for one answer: TypeSafe AI reads the person's
 * message and picks among the levels the model offers. One choice holds for the whole answer.
 */
export function createReasoningRouter({
  models,
  settings,
  typesafe,
  logger,
}: ReasoningRouterOptions) {
  return {
    /** The level chosen for this message; none when the model's own setting holds. */
    async levelFor(
      ref: string | null,
      text: string,
      signal: AbortSignal,
    ): Promise<ReasoningLevel | undefined> {
      const model = models.resolve(ref);
      const credentials = settings.find('typesafe');
      if (!model.autoReasoning || !credentials || text.trim() === '') return undefined;
      try {
        const choice = await typesafe.chooseReasoning(
          credentials.key,
          stateOf(text),
          model.reasoningLevels,
          signal,
        );
        return model.reasoningLevels.find((level) => level === choice);
      } catch (error) {
        // The answer doesn't depend on it: it goes on at the model's default.
        logger.warn({ err: error }, 'The reasoning effort could not be chosen.');
        return undefined;
      }
    },
  };
}

export type ReasoningRouter = ReturnType<typeof createReasoningRouter>;
