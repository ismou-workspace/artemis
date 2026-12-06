import type { Logger } from '@ismou-workspace/server-kit';
import type { ServiceSettingsService } from '../settings/service-settings.service';
import type { AnthropicClient } from './anthropic.client';

export interface ClaudeFilesOptions {
  anthropic: Pick<AnthropicClient, 'deleteFiles'>;
  settings: Pick<ServiceSettingsService, 'find'>;
  logger: Logger;
}

/**
 * The copies of files Claude was given (attachments, projects' files) or made, in its Files API:
 * they go with the files Artemis keeps.
 */
export function createClaudeFiles({ anthropic, settings, logger }: ClaudeFilesOptions) {
  return {
    /**
     * Deletes Claude's copies, with the key set now; never fails: a copy that can't be deleted
     * now stays there, logged.
     */
    async forget(fileIds: readonly (string | null)[]): Promise<void> {
      const ids = fileIds.filter((id): id is string => id !== null);
      const key = settings.find('anthropic')?.key;
      if (ids.length === 0 || !key) return;
      await anthropic.deleteFiles(key, ids).catch((error: unknown) => {
        logger.warn({ err: error, fileIds: ids }, "Claude's copies of files could not be deleted.");
      });
    },
  };
}

export type ClaudeFiles = ReturnType<typeof createClaudeFiles>;
