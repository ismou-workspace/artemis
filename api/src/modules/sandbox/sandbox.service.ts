import type { Logger } from '@ismou-workspace/server-kit';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import type { E2bSandboxClient, OpenedSandbox } from './e2b-sandbox.client';

export interface SandboxServiceOptions {
  client: E2bSandboxClient;
  settings: Pick<ServiceSettingsService, 'find'>;
  logger: Logger;
}

/** The sandboxes of conversations, on the E2B account administrators set. */
export function createSandboxService({ client, settings, logger }: SandboxServiceOptions) {
  const apiKey = () => settings.find('e2b')?.key ?? undefined;

  return {
    /** Whether conversations can have a sandbox now. */
    available(): boolean {
      return apiKey() !== undefined;
    },

    /** The conversation's sandbox, resumed, or a new one; `undefined` while E2B isn't set. */
    async open(
      sandboxId: string | null,
      metadata: Record<string, string>,
    ): Promise<OpenedSandbox | undefined> {
      const key = apiKey();
      return key === undefined ? undefined : client.open(key, sandboxId, metadata);
    },

    /** Deletes a conversation's sandbox; one E2B can't delete now expires by itself. */
    async discard(sandboxId: string): Promise<void> {
      const key = apiKey();
      if (key === undefined) return;
      await client.kill(key, sandboxId).catch((error: unknown) => {
        logger.warn({ err: error, sandboxId }, 'A sandbox could not be deleted.');
      });
    },
  };
}

export type SandboxService = ReturnType<typeof createSandboxService>;
