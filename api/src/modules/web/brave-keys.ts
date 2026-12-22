import type { Logger } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import { BraveCreditsExhausted } from './brave.gateway';

export interface BraveKeysOptions {
  settings: Pick<ServiceSettingsService, 'keysOf'>;
  logger: Logger;
}

/**
 * Brave Search's keys, used in turn: one with no credits left hands over to the next, and the
 * credit error only comes when all of them are spent.
 */
export function createBraveKeys({ settings, logger }: BraveKeysOptions) {
  /** The key Artemis uses now: the one after a key with no credits left. */
  let current = 0;

  return {
    /** Whether an administrator set one. */
    any(): boolean {
      return settings.keysOf('brave').length > 0;
    },

    /** Runs a Brave Search call with the keys in turn; its other errors are the call's own. */
    async run<Result>(call: (key: string) => Promise<Result>): Promise<Result> {
      const keys = settings.keysOf('brave');
      if (keys.length === 0) {
        throw new HTTPException(503, { message: 'Artemis has no Brave Search key yet.' });
      }
      for (let attempt = 0; attempt < keys.length; attempt++) {
        const index = current % keys.length;
        try {
          return await call(keys[index] ?? '');
        } catch (error) {
          if (!(error instanceof BraveCreditsExhausted)) throw error;
          logger.warn({ index }, 'A Brave Search key has no credits left: the next key is used.');
          current = (index + 1) % keys.length;
        }
      }
      throw new HTTPException(502, {
        message: 'Brave Search has no credits left on any of the keys Artemis has.',
      });
    },
  };
}

export type BraveKeys = ReturnType<typeof createBraveKeys>;
