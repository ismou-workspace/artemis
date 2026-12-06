import type { Logger } from '@ismou-workspace/server-kit';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import type { E2bAccount, E2bSandboxClient, OpenedSandbox } from './e2b-sandbox.client';

export interface SandboxServiceOptions {
  client: E2bSandboxClient;
  settings: Pick<ServiceSettingsService, 'find'>;
  logger: Logger;
}

/** The sandboxes of conversations, on the E2B account administrators set. */
export function createSandboxService({ client, settings, logger }: SandboxServiceOptions) {
  const account = (): E2bAccount | undefined => {
    const found = settings.find('e2b');
    return found?.key
      ? { apiKey: found.key, apiUrl: found.url, sandboxUrl: found.sandboxUrl }
      : undefined;
  };

  return {
    /** Whether conversations can have a sandbox now. */
    available(): boolean {
      return account() !== undefined;
    },

    /** The conversation's sandbox, resumed, or a new one; `undefined` while E2B isn't set. */
    async open(
      sandboxId: string | null,
      metadata: Record<string, string>,
    ): Promise<OpenedSandbox | undefined> {
      const found = account();
      return found === undefined ? undefined : client.open(found, sandboxId, metadata);
    },

    /** Deletes a conversation's sandbox; one E2B can't delete now expires by itself. */
    async discard(sandboxId: string): Promise<void> {
      const found = account();
      if (found === undefined) return;
      await client.kill(found, sandboxId).catch((error: unknown) => {
        logger.warn({ err: error, sandboxId }, 'A sandbox could not be deleted.');
      });
    },
  };
}

export type SandboxService = ReturnType<typeof createSandboxService>;
