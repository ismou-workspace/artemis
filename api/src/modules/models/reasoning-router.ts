import type { EffortChoice, ReasoningLevel } from '@ismou-workspace/artemis-contracts';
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
    /**
     * What the decision model chose for this message, and when it was asked; none when the
     * model's own setting holds.
     */
    async choose(
      ref: string | null,
      text: string,
      signal: AbortSignal,
    ): Promise<EffortChoice | undefined> {
      const model = models.resolve(ref);
      const credentials = settings.find('typesafe');
      if (!model.autoReasoning || !credentials || text.trim() === '') return undefined;
      const startedAt = new Date().toISOString();
      const chosen = (level: ReasoningLevel | null): EffortChoice => ({
        level,
        startedAt,
        endedAt: new Date().toISOString(),
      });
      try {
        const choice = await typesafe.chooseReasoning(
          credentials.key,
          stateOf(text),
          model.reasoningLevels,
          signal,
        );
        return chosen(model.reasoningLevels.find((level) => level === choice) ?? null);
      } catch (error) {
        // The answer doesn't depend on it: it goes on at the model's default.
        logger.warn({ err: error }, 'The reasoning effort could not be chosen.');
        return chosen(null);
      }
    },
  };
}

export type ReasoningRouter = ReturnType<typeof createReasoningRouter>;
